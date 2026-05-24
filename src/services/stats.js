// Aggregates rally events into per-player / per-team / per-match stat lines.
//
// We deliberately do this in JS rather than a Mongo aggregation pipeline:
// rally docs are small (one match averages 100-200 events), the math is
// straightforward, and a JS implementation is far easier to test/audit
// than a sequence of $group / $project stages.

import { Rally } from '../mongodb/Rally';
import { Match } from '../models/Match';
import { Team } from '../models/Team';
import { Player } from '../models/Player';
import { httpError } from '../core/errors';

// Counters we track per actor. Mirrors the rules.js terminal/non-terminal
// taxonomy so derived percentages match the live scoring engine.
export function emptyLine() {
  return {
    attack: { kills: 0, errors: 0, blocked: 0, inPlay: 0, attempts: 0, hitPercent: 0, killPercent: 0 },
    serve:  { aces: 0, errors: 0, in: 0, attempts: 0, acePercent: 0 },
    block:  { stuffs: 0, errors: 0, touches: 0 },
    dig:    { good: 0, errors: 0, total: 0 },
    reception: { good: 0, errors: 0, total: 0, passingAvg: 0, _passSum: 0, _passN: 0 },
    set:    { good: 0, errors: 0, total: 0 },
    bhe:    { errors: 0 },
    points: 0,
  };
}

export function ingest(line, ev) {
  switch (ev.type) {
    case 'ATTACK': {
      line.attack.attempts += 1;
      if (ev.result === 'KILL')      { line.attack.kills += 1;   line.points += 1; }
      else if (ev.result === 'ERROR'){ line.attack.errors += 1; }
      else if (ev.result === 'BLOCKED'){ line.attack.blocked += 1; }
      else if (ev.result === 'IN_PLAY'){ line.attack.inPlay += 1; }
      break;
    }
    case 'SERVE': {
      line.serve.attempts += 1;
      if (ev.result === 'ACE')        { line.serve.aces += 1; line.points += 1; }
      else if (ev.result === 'ERROR') { line.serve.errors += 1; }
      else if (ev.result === 'IN')    { line.serve.in += 1; }
      break;
    }
    case 'BLOCK': {
      if (ev.result === 'STUFF')      { line.block.stuffs += 1; line.points += 1; }
      else if (ev.result === 'ERROR') { line.block.errors += 1; }
      else if (ev.result === 'TOUCH') { line.block.touches += 1; }
      break;
    }
    case 'DIG': {
      line.dig.total += 1;
      if (ev.result === 'GOOD')       line.dig.good += 1;
      else if (ev.result === 'ERROR') line.dig.errors += 1;
      break;
    }
    case 'RECEPTION': {
      line.reception.total += 1;
      if (ev.result === 'GOOD')       line.reception.good += 1;
      else if (ev.result === 'ERROR') line.reception.errors += 1;
      if (typeof ev.receptionQuality === 'number') {
        line.reception._passSum += ev.receptionQuality;
        line.reception._passN += 1;
      }
      break;
    }
    case 'SET': {
      line.set.total += 1;
      if (ev.result === 'GOOD')       line.set.good += 1;
      else if (ev.result === 'ERROR') line.set.errors += 1;
      break;
    }
    case 'BHE': {
      line.bhe.errors += 1;
      break;
    }
    default: break;
  }
}

export function finalize(line) {
  // Hit % = (kills - errors) / attempts (NCAA standard)
  if (line.attack.attempts > 0) {
    line.attack.hitPercent = (line.attack.kills - line.attack.errors) / line.attack.attempts;
    line.attack.killPercent = line.attack.kills / line.attack.attempts;
  }
  if (line.serve.attempts > 0) {
    line.serve.acePercent = line.serve.aces / line.serve.attempts;
  }
  if (line.reception._passN > 0) {
    line.reception.passingAvg = line.reception._passSum / line.reception._passN;
  }
  delete line.reception._passSum;
  delete line.reception._passN;
  return line;
}

// ---- Public API ---------------------------------------------------------

// Aggregate a single match into per-player stat lines.
// Returns: { match, homePlayers, awayPlayers, teamTotals: { home, away } }
export async function buildMatchStats(matchId) {
  const match = await Match.findByPk(matchId, {
    include: [
      { model: Team, as: 'homeTeam' },
      { model: Team, as: 'awayTeam' },
    ],
  });
  if (!match) throw httpError(404, 'Match not found');

  const rallies = await Rally.find({ matchId: match.id }).lean();
  // Map: playerId -> { side, line }
  const byPlayer = new Map();
  // Also accumulate team totals separately (since we may have events from
  // bench substitutes that already left the lineup).
  const teamTotals = { home: emptyLine(), away: emptyLine() };

  for (const r of rallies) {
    for (const ev of r.events) {
      const teamSide = ev.actorSide === 'HOME' ? 'home' : 'away';
      ingest(teamTotals[teamSide], ev);

      let entry = byPlayer.get(ev.playerId);
      if (!entry) {
        entry = { playerId: ev.playerId, side: ev.actorSide, line: emptyLine() };
        byPlayer.set(ev.playerId, entry);
      }
      ingest(entry.line, ev);
    }
  }

  // Resolve player records for display.
  const playerIds = Array.from(byPlayer.keys());
  const players = playerIds.length
    ? await Player.findAll({ where: { id: playerIds } })
    : [];
  const playerById = new Map(players.map(p => [p.id, p]));

  const decorate = (entry) => {
    const p = playerById.get(entry.playerId);
    finalize(entry.line);
    return {
      playerId: entry.playerId,
      jerseyNumber: p?.jerseyNumber ?? null,
      fullName: p?.fullName ?? `#${entry.playerId}`,
      position: p?.position ?? null,
      isLibero: p?.isLibero ?? false,
      teamId: p?.teamId ?? null,
      side: entry.side,
      stats: entry.line,
    };
  };

  const all = Array.from(byPlayer.values()).map(decorate);
  const homePlayers = all.filter(x => x.side === 'HOME').sort((a, b) => (a.jerseyNumber ?? 0) - (b.jerseyNumber ?? 0));
  const awayPlayers = all.filter(x => x.side === 'AWAY').sort((a, b) => (a.jerseyNumber ?? 0) - (b.jerseyNumber ?? 0));

  finalize(teamTotals.home);
  finalize(teamTotals.away);

  return {
    match: {
      id: match.id,
      status: match.status,
      homeTeam: match.homeTeam ? { id: match.homeTeam.id, name: match.homeTeam.name, shortName: match.homeTeam.shortName, logoUrl: match.homeTeam.logoUrl } : null,
      awayTeam: match.awayTeam ? { id: match.awayTeam.id, name: match.awayTeam.name, shortName: match.awayTeam.shortName, logoUrl: match.awayTeam.logoUrl } : null,
      setsWonHome: match.setsWonHome,
      setsWonAway: match.setsWonAway,
      winnerSide: match.winnerSide,
      scheduledAt: match.scheduledAt,
      finishedAt: match.finishedAt,
      venue: match.venue,
    },
    homePlayers, awayPlayers, teamTotals,
  };
}

// Per-player career stats across all matches (optionally scoped by tournament).
export async function buildPlayerStats(playerId, { tournamentId } = {}) {
  const player = await Player.findByPk(playerId, {
    include: [{ model: Team, attributes: ['id', 'name', 'shortName', 'logoUrl'] }],
  });
  if (!player) throw httpError(404, 'Player not found');

  // Find all match IDs the player's team participated in.
  const matchWhere = {
    [require('sequelize').Op.or]: [
      { homeTeamId: player.teamId },
      { awayTeamId: player.teamId },
    ],
  };
  if (tournamentId) matchWhere.tournamentId = tournamentId;
  const matches = await Match.findAll({ where: matchWhere, attributes: ['id'] });
  const matchIds = matches.map(m => m.id);

  let rallies = [];
  if (matchIds.length > 0) {
    rallies = await Rally.find({ matchId: { $in: matchIds } }).lean();
  }

  const line = emptyLine();
  const matchesPlayed = new Set();
  for (const r of rallies) {
    for (const ev of r.events) {
      if (ev.playerId === playerId) {
        ingest(line, ev);
        matchesPlayed.add(r.matchId);
      }
    }
  }
  finalize(line);

  return {
    player: {
      id: player.id,
      jerseyNumber: player.jerseyNumber,
      fullName: player.fullName,
      position: player.position,
      isLibero: player.isLibero,
      photoUrl: player.photoUrl,
      spotlightNote: player.spotlightNote,
      team: player.Team ? {
        id: player.Team.id, name: player.Team.name,
        shortName: player.Team.shortName, logoUrl: player.Team.logoUrl,
      } : null,
    },
    matchesPlayed: matchesPlayed.size,
    stats: line,
  };
}

// Per-team aggregate stats (across all matches).
export async function buildTeamStats(teamId, { tournamentId } = {}) {
  const team = await Team.findByPk(teamId, { include: [{ model: Player, as: 'players' }] });
  if (!team) throw httpError(404, 'Team not found');

  const matchWhere = {
    [require('sequelize').Op.or]: [
      { homeTeamId: teamId },
      { awayTeamId: teamId },
    ],
  };
  if (tournamentId) matchWhere.tournamentId = tournamentId;
  const matches = await Match.findAll({ where: matchWhere });

  const line = emptyLine();
  let wins = 0, losses = 0;
  let setsWon = 0, setsLost = 0;
  for (const m of matches) {
    const isHome = m.homeTeamId === teamId;
    const teamSide = isHome ? 'HOME' : 'AWAY';
    const oppSide = isHome ? 'AWAY' : 'HOME';
    if (m.status === 'FINISHED') {
      if (m.winnerSide === teamSide) wins += 1;
      else if (m.winnerSide === oppSide) losses += 1;
    }
    setsWon += isHome ? m.setsWonHome : m.setsWonAway;
    setsLost += isHome ? m.setsWonAway : m.setsWonHome;
  }
  const matchIds = matches.map(m => m.id);
  let rallies = [];
  if (matchIds.length > 0) {
    rallies = await Rally.find({ matchId: { $in: matchIds } }).lean();
  }
  const matchSideById = new Map(matches.map(m => [m.id, m.homeTeamId === teamId ? 'HOME' : 'AWAY']));
  for (const r of rallies) {
    const teamSide = matchSideById.get(r.matchId);
    for (const ev of r.events) {
      if (ev.actorSide === teamSide) ingest(line, ev);
    }
  }
  finalize(line);

  return {
    team: {
      id: team.id, name: team.name, shortName: team.shortName,
      color: team.color, logoUrl: team.logoUrl,
      playersCount: team.players?.length || 0,
    },
    summary: {
      matchesPlayed: matches.filter(m => m.status === 'FINISHED').length,
      wins, losses, setsWon, setsLost,
    },
    stats: line,
  };
}
