// Statistics persistence layer.
//
// Bridges the in-memory aggregations produced by services/stats.js with
// the seven Sequelize statistic tables (match-, tournament-, career-level
// for both players and teams). The pattern is:
//
//   recordEvent()  →  persistMatchStats()       (match-level rows, every event)
//   match FINISHED →  finalizeMatchStats()       (mvp, spectators, duration)
//                  →  persistTournamentStats()   (tournament-level aggregates)
//                  →  persistCareerStats()       (career-level aggregates)
//   step-back      →  persistMatchStats()        (idempotent recompute)
//
// All writes use UPSERT so they are safe to re-run.
//
// Computation strategy: tournament and career rows are derived by
// SUMming over the player_match_statistics / team_match_statistics rows
// rather than re-aggregating MongoDB events again. That keeps the rally
// scan cost paid once per event (in persistMatchStats) and the post-match
// aggregations cheap.

import { Op } from 'sequelize';
import {
  Match, MatchSet, Player,
  MatchStatistic, PlayerMatchStatistic, PlayerTournamentStatistic,
  PlayerCareerStatistic, TeamMatchStatistic, TeamTournamentStatistic,
  TeamCareerStatistic,
} from '../models';
import { buildMatchStats } from './stats';
import { redisClient } from '../config/redis';
import { publishTournamentChange } from '../realtime/publisher';

// ---- helpers ---------------------------------------------------------------

// Flatten the nested per-player stat line into the columns of the
// player_match_statistics row.
function flattenPlayer(line) {
  const errors =
    line.attack.errors +
    line.serve.errors +
    line.block.errors +
    line.reception.errors +
    line.set.errors +
    line.bhe.errors;

  const attackAttempts = line.attack.attempts;
  const attackKills = line.attack.kills;

  // Hit efficiency = (kills - errors - blocked) / attempts, clamped.
  const eff = attackAttempts > 0
    ? (attackKills - line.attack.errors - line.attack.blocked) / attackAttempts
    : 0;

  return {
    setsPlayed: 0, // filled in by caller — we don't infer per-rally
    totalPoints: line.points,
    attackAttempts,
    attackSuccesses: attackKills,
    blockAttempts: line.block.stuffs + line.block.errors + line.block.touches,
    blockSuccesses: line.block.stuffs,
    serveAttempts: line.serve.attempts,
    serveSuccesses: line.serve.aces,
    receptionAttempts: line.reception.total,
    receptionSuccesses: line.reception.good,
    digAttempts: line.dig.total,
    digSuccesses: line.dig.good,
    setAttempts: line.set.total,
    setSuccesses: line.set.good,
    errors,
    efficiencyRate: Math.round(eff * 1000) / 1000,
  };
}

// Flatten the team-level aggregation into team_match_statistics columns.
function flattenTeam(ownLine, oppLine, ownSetsPoints, oppSetsPoints) {
  const ownErrors =
    ownLine.attack.errors +
    ownLine.serve.errors +
    ownLine.block.errors +
    ownLine.reception.errors +
    ownLine.set.errors +
    ownLine.bhe.errors;

  const oppErrors =
    oppLine.attack.errors +
    oppLine.serve.errors +
    oppLine.block.errors +
    oppLine.reception.errors +
    oppLine.set.errors +
    oppLine.bhe.errors;

  const attackEff = ownLine.attack.attempts > 0
    ? ((ownLine.attack.kills - ownLine.attack.errors - ownLine.attack.blocked) /
       ownLine.attack.attempts) * 100
    : 0;

  const sideOut = ownLine.reception.total > 0
    ? (ownLine.reception.good / ownLine.reception.total) * 100
    : 0;

  return {
    totalPoints: ownSetsPoints,
    attackPercentage: Math.round(attackEff * 10) / 10,
    blockPoints: ownLine.block.stuffs,
    servePoints: ownLine.serve.aces,
    opponentErrors: oppErrors,
    totalErrors: ownErrors,
    sideOutPercentage: Math.round(sideOut * 10) / 10,
    pointDifferential: ownSetsPoints - oppSetsPoints,
  };
}

// Empty stat columns (for inserting a zero row when no events yet).
function zeroStatColumns() {
  return {
    setsPlayed: 0, totalPoints: 0,
    attackAttempts: 0, attackSuccesses: 0,
    blockAttempts: 0, blockSuccesses: 0,
    serveAttempts: 0, serveSuccesses: 0,
    receptionAttempts: 0, receptionSuccesses: 0,
    digAttempts: 0, digSuccesses: 0,
    setAttempts: 0, setSuccesses: 0,
    errors: 0, efficiencyRate: 0,
  };
}

// Sum two stat objects together (helper for tournament/career aggregation).
function addStats(a, b) {
  const out = {};
  for (const k of [
    'matchesPlayed', 'setsPlayed', 'totalPoints',
    'attackAttempts', 'attackSuccesses',
    'blockAttempts', 'blockSuccesses',
    'serveAttempts', 'serveSuccesses',
    'receptionAttempts', 'receptionSuccesses',
    'digAttempts', 'digSuccesses',
    'setAttempts', 'setSuccesses',
    'errors',
  ]) {
    out[k] = (a[k] || 0) + (b[k] || 0);
  }
  // Recompute efficiency from totals (not averaged).
  const att = out.attackAttempts;
  out.efficiencyRate = att > 0
    ? Math.round(((out.attackSuccesses) / att) * 1000) / 1000
    : 0;
  return out;
}

function addTeamStats(a, b) {
  const out = {};
  for (const k of [
    'matchesPlayed', 'matchesWon', 'matchesLost',
    'totalPoints', 'blockPoints', 'servePoints',
    'opponentErrors', 'totalErrors', 'pointDifferential',
  ]) {
    out[k] = (a[k] || 0) + (b[k] || 0);
  }
  // Percentages: weighted average makes more sense than naive sum.
  // We approximate using attack attempts and reception attempts as weights.
  const totalReceived = (a.receptionAttempts || 0) + (b.receptionAttempts || 0);
  // No direct attempts on team aggregate — keep simple average.
  out.attackPercentage = (a.attackPercentage + b.attackPercentage) / 2 || 0;
  out.sideOutPercentage = (a.sideOutPercentage + b.sideOutPercentage) / 2 || 0;
  return out;
}

// ---- 1. Per-event match-level persist --------------------------------------

// Called on every recordEvent (and step-back) to keep match-level stat
// rows in sync with the latest rally state. Idempotent — uses UPSERT.
export async function persistMatchStats(matchId) {
  const match = await Match.findByPk(matchId);
  if (!match) return;

  const stats = await buildMatchStats(matchId);

  // sets_played for a player: count distinct sets they appeared in lineup OR
  // produced an event in. We compute this from the MatchSet lineups.
  const sets = await MatchSet.findAll({ where: { matchId } });
  const playerSets = new Map(); // playerId -> setsPlayed
  for (const s of sets) {
    const lineup = [...(s.lineupHome || []), ...(s.lineupAway || [])];
    for (const pid of lineup) {
      playerSets.set(pid, (playerSets.get(pid) || 0) + 1);
    }
  }

  // ---- Per-player rows -------------------------------------------------
  const allPlayers = [...stats.homePlayers, ...stats.awayPlayers];
  for (const p of allPlayers) {
    const cols = flattenPlayer(p.stats);
    cols.setsPlayed = playerSets.get(p.playerId) || 0;
    await PlayerMatchStatistic.upsert({
      playerId: p.playerId,
      matchId,
      ...cols,
      computedAt: new Date(),
    });
  }

  // ---- Per-team rows ---------------------------------------------------
  // Points scored by each side across all completed sets (and current set).
  let homePts = 0, awayPts = 0;
  for (const s of sets) {
    homePts += s.scoreHome;
    awayPts += s.scoreAway;
  }

  const homeCols = flattenTeam(stats.teamTotals.home, stats.teamTotals.away, homePts, awayPts);
  const awayCols = flattenTeam(stats.teamTotals.away, stats.teamTotals.home, awayPts, homePts);

  const [homeRow] = await TeamMatchStatistic.upsert({
    teamId: match.homeTeamId,
    matchId,
    ...homeCols,
    computedAt: new Date(),
  });
  const [awayRow] = await TeamMatchStatistic.upsert({
    teamId: match.awayTeamId,
    matchId,
    ...awayCols,
    computedAt: new Date(),
  });

  // ---- Match-level row -------------------------------------------------
  const completedSets = sets.filter(s => s.status === 'FINISHED').length;
  await MatchStatistic.upsert({
    matchId,
    durationMinutes: match.finishedAt && match.startedAt
      ? Math.round((match.finishedAt - match.startedAt) / 60000)
      : null,
    totalSets: completedSets,
    homeTeamStatId: homeRow?.id,
    awayTeamStatId: awayRow?.id,
    spectators: 0, // updated in finalizeMatchStats
    mvpPlayerId: null, // updated in finalizeMatchStats
    computedAt: new Date(),
  });

  // Notify any tournament-room subscribers that match data shifted.
  // Standings (which includes live matches) will be re-fetched by clients
  // on this signal; the leaderboard updates only on match-finished.
  if (match.tournamentId) {
    publishTournamentChange(match.tournamentId, 'match-event');
  }
}

// ---- 2. Match finalize (FINISHED status) ----------------------------------

// Picks MVP (highest total_points across both teams) + sets spectator count
// from Redis + duration. Called once when match transitions to FINISHED.
export async function finalizeMatchStats(matchId) {
  const match = await Match.findByPk(matchId);
  if (!match) return;

  // Refresh match-level rows first.
  await persistMatchStats(matchId);

  // MVP = player with highest total_points in this match.
  const players = await PlayerMatchStatistic.findAll({
    where: { matchId },
    order: [['totalPoints', 'DESC']],
    limit: 1,
  });
  const mvpId = players.length > 0 && players[0].totalPoints > 0
    ? players[0].playerId
    : null;

  // Spectator count from Redis SET (Socket.IO subscribers).
  let spectators = 0;
  try {
    const key = `match:viewers:${matchId}`;
    spectators = await redisClient.sCard(key);
  } catch (e) {
    // Redis unavailable — leave at 0 rather than fail the finalize.
  }

  // Duration from match timestamps.
  const duration = match.finishedAt && match.startedAt
    ? Math.round((match.finishedAt - match.startedAt) / 60000)
    : null;

  await MatchStatistic.update(
    { mvpPlayerId: mvpId, spectators, durationMinutes: duration, computedAt: new Date() },
    { where: { matchId } }
  );
}

// ---- 3. Tournament-level aggregate ----------------------------------------

// Called on match FINISHED. Recomputes tournament aggregates for the
// tournament that the just-finished match belongs to (if any) by SUM-ming
// the per-match rows for each participating player/team.
export async function persistTournamentStats(matchId) {
  const match = await Match.findByPk(matchId);
  if (!match || !match.tournamentId) return;
  const tournamentId = match.tournamentId;

  // All matches in this tournament.
  const tourMatches = await Match.findAll({
    where: { tournamentId, status: 'FINISHED' },
  });
  const tourMatchIds = tourMatches.map(m => m.id);
  if (tourMatchIds.length === 0) return;

  // ---- Players ---------------------------------------------------------
  // Gather every player who has any per-match row in this tournament.
  const playerRows = await PlayerMatchStatistic.findAll({
    where: { matchId: { [Op.in]: tourMatchIds } },
  });
  const byPlayer = new Map();
  for (const r of playerRows) {
    const acc = byPlayer.get(r.playerId) || { matchesPlayed: 0, ...zeroStatColumns() };
    acc.matchesPlayed += 1;
    const next = addStats(acc, {
      setsPlayed: r.setsPlayed,
      totalPoints: r.totalPoints,
      attackAttempts: r.attackAttempts,
      attackSuccesses: r.attackSuccesses,
      blockAttempts: r.blockAttempts,
      blockSuccesses: r.blockSuccesses,
      serveAttempts: r.serveAttempts,
      serveSuccesses: r.serveSuccesses,
      receptionAttempts: r.receptionAttempts,
      receptionSuccesses: r.receptionSuccesses,
      digAttempts: r.digAttempts,
      digSuccesses: r.digSuccesses,
      setAttempts: r.setAttempts,
      setSuccesses: r.setSuccesses,
      errors: r.errors,
    });
    next.matchesPlayed = acc.matchesPlayed;
    byPlayer.set(r.playerId, next);
  }
  for (const [playerId, cols] of byPlayer.entries()) {
    await PlayerTournamentStatistic.upsert({
      playerId, tournamentId,
      ...cols,
      computedAt: new Date(),
    });
  }

  // ---- Teams -----------------------------------------------------------
  const teamRows = await TeamMatchStatistic.findAll({
    where: { matchId: { [Op.in]: tourMatchIds } },
  });
  const byTeam = new Map();
  for (const r of teamRows) {
    const acc = byTeam.get(r.teamId) || {
      matchesPlayed: 0, matchesWon: 0, matchesLost: 0,
      totalPoints: 0, blockPoints: 0, servePoints: 0,
      opponentErrors: 0, totalErrors: 0, pointDifferential: 0,
      attackPercentage: 0, sideOutPercentage: 0,
    };
    acc.matchesPlayed += 1;
    const m = tourMatches.find(mm => mm.id === r.matchId);
    if (m && m.winnerSide) {
      const isHome = m.homeTeamId === r.teamId;
      if ((isHome && m.winnerSide === 'HOME') || (!isHome && m.winnerSide === 'AWAY')) {
        acc.matchesWon += 1;
      } else {
        acc.matchesLost += 1;
      }
    }
    acc.totalPoints += r.totalPoints;
    acc.blockPoints += r.blockPoints;
    acc.servePoints += r.servePoints;
    acc.opponentErrors += r.opponentErrors;
    acc.totalErrors += r.totalErrors;
    acc.pointDifferential += r.pointDifferential;
    // Average the percentages weighted by matches played.
    acc.attackPercentage =
      ((acc.attackPercentage * (acc.matchesPlayed - 1)) + r.attackPercentage) / acc.matchesPlayed;
    acc.sideOutPercentage =
      ((acc.sideOutPercentage * (acc.matchesPlayed - 1)) + r.sideOutPercentage) / acc.matchesPlayed;
    byTeam.set(r.teamId, acc);
  }
  for (const [teamId, cols] of byTeam.entries()) {
    await TeamTournamentStatistic.upsert({
      teamId, tournamentId,
      ...cols,
      attackPercentage: Math.round(cols.attackPercentage * 10) / 10,
      sideOutPercentage: Math.round(cols.sideOutPercentage * 10) / 10,
      computedAt: new Date(),
    });
  }
}

// ---- 4. Career-level aggregate --------------------------------------------

// Called on match FINISHED. Recomputes career totals for each player/team
// that participated in the just-finished match by SUM-ming all of their
// per-match rows across all tournaments.
export async function persistCareerStats(matchId) {
  const match = await Match.findByPk(matchId);
  if (!match) return;

  // Only recompute career for the players/teams that participated in
  // *this* match (their rows are the ones whose total just changed).
  const playerRows = await PlayerMatchStatistic.findAll({
    where: { matchId },
    attributes: ['playerId'],
  });
  const playerIds = [...new Set(playerRows.map(r => r.playerId))];

  for (const playerId of playerIds) {
    const all = await PlayerMatchStatistic.findAll({ where: { playerId } });
    const acc = { matchesPlayed: 0, tournamentsPlayed: 0, ...zeroStatColumns() };
    const tournamentSet = new Set();
    for (const r of all) {
      acc.matchesPlayed += 1;
      const m = await Match.findByPk(r.matchId, { attributes: ['tournamentId'] });
      if (m?.tournamentId) tournamentSet.add(m.tournamentId);
      Object.assign(acc, addStats(acc, {
        setsPlayed: r.setsPlayed,
        totalPoints: r.totalPoints,
        attackAttempts: r.attackAttempts,
        attackSuccesses: r.attackSuccesses,
        blockAttempts: r.blockAttempts,
        blockSuccesses: r.blockSuccesses,
        serveAttempts: r.serveAttempts,
        serveSuccesses: r.serveSuccesses,
        receptionAttempts: r.receptionAttempts,
        receptionSuccesses: r.receptionSuccesses,
        digAttempts: r.digAttempts,
        digSuccesses: r.digSuccesses,
        setAttempts: r.setAttempts,
        setSuccesses: r.setSuccesses,
        errors: r.errors,
      }));
      acc.matchesPlayed = acc.matchesPlayed; // preserved
    }
    acc.tournamentsPlayed = tournamentSet.size;
    await PlayerCareerStatistic.upsert({
      playerId,
      ...acc,
      computedAt: new Date(),
    });
  }

  // ---- Teams -----------------------------------------------------------
  const teamRows = await TeamMatchStatistic.findAll({
    where: { matchId },
    attributes: ['teamId'],
  });
  const teamIds = [...new Set(teamRows.map(r => r.teamId))];

  for (const teamId of teamIds) {
    const all = await TeamMatchStatistic.findAll({ where: { teamId } });
    let acc = {
      matchesPlayed: 0, matchesWon: 0, matchesLost: 0,
      totalPoints: 0, blockPoints: 0, servePoints: 0,
      opponentErrors: 0, totalErrors: 0, pointDifferential: 0,
      attackPercentage: 0, sideOutPercentage: 0,
    };
    let percentageCount = 0;
    for (const r of all) {
      acc.matchesPlayed += 1;
      const m = await Match.findByPk(r.matchId, { attributes: ['homeTeamId', 'winnerSide'] });
      if (m?.winnerSide) {
        const isHome = m.homeTeamId === teamId;
        if ((isHome && m.winnerSide === 'HOME') || (!isHome && m.winnerSide === 'AWAY')) {
          acc.matchesWon += 1;
        } else {
          acc.matchesLost += 1;
        }
      }
      acc.totalPoints += r.totalPoints;
      acc.blockPoints += r.blockPoints;
      acc.servePoints += r.servePoints;
      acc.opponentErrors += r.opponentErrors;
      acc.totalErrors += r.totalErrors;
      acc.pointDifferential += r.pointDifferential;
      percentageCount += 1;
      acc.attackPercentage += r.attackPercentage;
      acc.sideOutPercentage += r.sideOutPercentage;
    }
    if (percentageCount > 0) {
      acc.attackPercentage = Math.round((acc.attackPercentage / percentageCount) * 10) / 10;
      acc.sideOutPercentage = Math.round((acc.sideOutPercentage / percentageCount) * 10) / 10;
    }
    await TeamCareerStatistic.upsert({
      teamId,
      ...acc,
      computedAt: new Date(),
    });
  }
}

// ---- 5. Bundle helper -----------------------------------------------------

// Run by services/match.js when a match transitions to FINISHED:
//   1. recompute match-level stat rows one last time,
//   2. compute mvp + spectators + duration,
//   3. roll up to tournament-level,
//   4. roll up to career-level.
export async function onMatchFinished(matchId) {
  await finalizeMatchStats(matchId);
  await persistTournamentStats(matchId);
  await persistCareerStats(matchId);
  const m = await Match.findByPk(matchId, { attributes: ['tournamentId'] });
  if (m?.tournamentId) publishTournamentChange(m.tournamentId, 'match-finished');
}
