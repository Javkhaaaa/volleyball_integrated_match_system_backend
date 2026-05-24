import { sequelize, Match, MatchSet, Team, Player } from '../models';
import { MATCH_STATUS } from '../models/Match';
import { SET_STATUS } from '../models/Set';
import { Rally } from '../mongodb/Rally';
import {
  applyEvent, applySubstitution as applySubInState, newRally, newSetState,
} from '../domain/score-aggregator';
import { SIDE, opposite } from '../domain/rules';
import { httpError } from '../core/errors';
import { redisClient } from '../config/redis';
import { persistMatchStats, onMatchFinished } from './stats-persistence';

// Helpers ------------------------------------------------------------------

function matchStateOf(match) {
  return {
    status: match.status === MATCH_STATUS.LIVE ? 'LIVE' : 'FINISHED',
    currentSetNumber: match.currentSetNumber,
    setsWon: { home: match.setsWonHome, away: match.setsWonAway },
    winnerSide: match.winnerSide,
  };
}

function setStateOf(set) {
  return {
    setNumber: set.setNumber,
    status: set.status === SET_STATUS.LIVE ? 'LIVE' : (set.status === SET_STATUS.FINISHED ? 'FINISHED' : 'PENDING'),
    score: { home: set.scoreHome, away: set.scoreAway },
    servingSide: set.servingSide,
    lineup: { home: set.lineupHome || [], away: set.lineupAway || [] },
    subsUsed: { home: set.subsUsedHome, away: set.subsUsedAway },
    winnerSide: set.winnerSide,
  };
}

async function snapshotKey(matchId) { return `scoreboard:${matchId}`; }

export async function buildScoreboard(matchId) {
  const match = await Match.findByPk(matchId, {
    include: [
      { model: Team, as: 'homeTeam' },
      { model: Team, as: 'awayTeam' },
      { model: MatchSet, as: 'sets' },
    ],
  });
  if (!match) return null;
  const currentSet = (match.sets || []).find(s => s.setNumber === match.currentSetNumber) || null;
  const liveRally = currentSet
    ? await Rally.findOne({ matchId, setNumber: currentSet.setNumber, status: 'OPEN' }).lean()
    : null;
  return {
    match: {
      id: match.id,
      status: match.status,
      homeTeam: match.homeTeam ? { id: match.homeTeam.id, name: match.homeTeam.name, shortName: match.homeTeam.shortName, color: match.homeTeam.color } : null,
      awayTeam: match.awayTeam ? { id: match.awayTeam.id, name: match.awayTeam.name, shortName: match.awayTeam.shortName, color: match.awayTeam.color } : null,
      currentSetNumber: match.currentSetNumber,
      setsWon: { home: match.setsWonHome, away: match.setsWonAway },
      winnerSide: match.winnerSide,
    },
    sets: (match.sets || []).sort((a, b) => a.setNumber - b.setNumber).map(s => ({
      setNumber: s.setNumber,
      status: s.status,
      scoreHome: s.scoreHome,
      scoreAway: s.scoreAway,
      servingSide: s.servingSide,
      lineupHome: s.lineupHome,
      lineupAway: s.lineupAway,
      subsUsedHome: s.subsUsedHome,
      subsUsedAway: s.subsUsedAway,
      winnerSide: s.winnerSide,
    })),
    rally: liveRally
      ? {
          rallyNumber: liveRally.rallyNumber,
          servingSideAtStart: liveRally.servingSideAtStart,
          events: liveRally.events,
        }
      : null,
  };
}

async function saveScoreboard(matchId, snapshot) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.set(await snapshotKey(matchId), JSON.stringify(snapshot), { EX: 3600 });
  } catch (e) {
    console.warn('[redis] snapshot failed:', e.message);
  }
}

// Lifecycle ----------------------------------------------------------------

export async function createMatch(input) {
  if (input.homeTeamId === input.awayTeamId) {
    throw httpError(400, 'home and away teams must differ');
  }
  return Match.create(input);
}

export async function startMatch(matchId, { lineupHome, lineupAway, liberoHome, liberoAway, servingSide = SIDE.HOME, statisticianId }) {
  return sequelize.transaction(async (tx) => {
    const match = await Match.findByPk(matchId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!match) throw httpError(404, 'Match not found');
    if (match.status !== MATCH_STATUS.SCHEDULED) {
      throw httpError(400, `Match cannot start from status ${match.status}`);
    }
    if (!Array.isArray(lineupHome) || lineupHome.length !== 6) throw httpError(400, 'lineupHome must be 6 player IDs');
    if (!Array.isArray(lineupAway) || lineupAway.length !== 6) throw httpError(400, 'lineupAway must be 6 player IDs');

    match.status = MATCH_STATUS.LIVE;
    match.startedAt = new Date();
    match.currentSetNumber = 1;
    match.setsWonHome = 0;
    match.setsWonAway = 0;
    match.statisticianId = statisticianId || match.statisticianId || null;
    await match.save({ transaction: tx });

    const set = await MatchSet.create({
      matchId: match.id,
      setNumber: 1,
      status: SET_STATUS.LIVE,
      servingSide,
      lineupHome, lineupAway, liberoHome: liberoHome || null, liberoAway: liberoAway || null,
      subsUsedHome: 0, subsUsedAway: 0,
      startedAt: new Date(),
    }, { transaction: tx });

    await Rally.create({
      matchId: match.id,
      setNumber: 1,
      rallyNumber: 1,
      status: 'OPEN',
      servingSideAtStart: servingSide,
      events: [],
      startedAt: new Date(),
    });
    return { match, set };
  });
}

export async function startNextSet(matchId, { lineupHome, lineupAway, liberoHome, liberoAway, servingSide }) {
  return sequelize.transaction(async (tx) => {
    const match = await Match.findByPk(matchId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!match) throw httpError(404, 'Match not found');
    if (match.status !== MATCH_STATUS.LIVE) throw httpError(400, `Match status ${match.status}`);
    const setNumber = match.currentSetNumber;
    const existing = await MatchSet.findOne({ where: { matchId, setNumber }, transaction: tx });
    if (existing && existing.status !== SET_STATUS.PENDING) {
      // already started or finished
      throw httpError(400, `Set ${setNumber} is not pending (status=${existing.status})`);
    }
    const set = existing || await MatchSet.create({
      matchId, setNumber, status: SET_STATUS.LIVE,
    }, { transaction: tx });
    set.status = SET_STATUS.LIVE;
    set.scoreHome = 0; set.scoreAway = 0;
    set.lineupHome = lineupHome; set.lineupAway = lineupAway;
    set.liberoHome = liberoHome || null; set.liberoAway = liberoAway || null;
    set.subsUsedHome = 0; set.subsUsedAway = 0;
    set.servingSide = servingSide;
    set.startedAt = new Date();
    await set.save({ transaction: tx });

    const lastRally = await Rally.findOne({ matchId, setNumber }).sort({ rallyNumber: -1 }).lean();
    const rallyNumber = lastRally ? lastRally.rallyNumber + 1 : 1;
    await Rally.create({
      matchId, setNumber, rallyNumber,
      status: 'OPEN', servingSideAtStart: servingSide, events: [],
      startedAt: new Date(),
    });
    return { match, set };
  });
}

// Recording an event ------------------------------------------------------

export async function recordEvent(matchId, raw) {
  // Re-fetch the canonical state inside a serialized critical path so concurrent
  // events on the same match don't race.
  return sequelize.transaction(async (tx) => {
    const match = await Match.findByPk(matchId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!match) throw httpError(404, 'Match not found');
    if (match.status !== MATCH_STATUS.LIVE) throw httpError(400, `Match is ${match.status}`);

    const set = await MatchSet.findOne({
      where: { matchId, setNumber: match.currentSetNumber },
      transaction: tx,
      lock: tx.LOCK.UPDATE,
    });
    if (!set || set.status !== SET_STATUS.LIVE) {
      throw httpError(400, `Active set not LIVE for match ${matchId}`);
    }

    const liveRally = await Rally.findOne({ matchId, setNumber: set.setNumber, status: 'OPEN' });
    if (!liveRally) throw httpError(400, 'No open rally; start a new set or rally');

    const matchState = matchStateOf(match);
    const setState = setStateOf(set);
    const rallyState = {
      rallyNumber: liveRally.rallyNumber,
      status: 'OPEN',
      events: liveRally.events.map(e => ({
        sequence: e.sequence, type: e.type, result: e.result,
        actorSide: e.actorSide, playerId: e.playerId,
      })),
    };

    const out = applyEvent(matchState, setState, rallyState, raw);
    const newEvent = out.rallyState.events[out.rallyState.events.length - 1];

    // Persist Mongo: append event, close rally if terminal.
    liveRally.events.push({
      sequence: newEvent.sequence,
      type: newEvent.type,
      result: newEvent.result,
      actorSide: newEvent.actorSide,
      playerId: newEvent.playerId,
      receptionQuality: raw.receptionQuality,
      attackZone: raw.attackZone,
      notes: raw.notes,
      createdAt: new Date(),
    });
    if (out.effects.terminal) {
      liveRally.status = 'CLOSED';
      liveRally.winnerSide = out.effects.pointTo;
      liveRally.scoreAfter = out.setState.score;
      liveRally.endedAt = new Date();
    }
    await liveRally.save();

    // Persist MySQL set + match.
    if (out.effects.terminal) {
      set.scoreHome = out.setState.score.home;
      set.scoreAway = out.setState.score.away;
      set.servingSide = out.setState.servingSide;
      set.lineupHome = out.setState.lineup.home;
      set.lineupAway = out.setState.lineup.away;
      if (out.effects.setEnded) {
        set.status = SET_STATUS.FINISHED;
        set.winnerSide = out.effects.setWinner;
        set.finishedAt = new Date();
      }
      await set.save({ transaction: tx });

      match.setsWonHome = out.matchState.setsWon.home;
      match.setsWonAway = out.matchState.setsWon.away;
      match.currentSetNumber = out.matchState.currentSetNumber;
      if (out.effects.matchEnded) {
        match.status = MATCH_STATUS.FINISHED;
        match.winnerSide = out.effects.matchWinner;
        match.finishedAt = new Date();
      }
      await match.save({ transaction: tx });

      // Open next rally if the set is still LIVE
      if (!out.effects.setEnded) {
        const nextRallyNumber = liveRally.rallyNumber + 1;
        await Rally.create({
          matchId, setNumber: set.setNumber, rallyNumber: nextRallyNumber,
          status: 'OPEN', servingSideAtStart: set.servingSide, events: [],
          startedAt: new Date(),
        });
      }
    }

    return { effects: out.effects, event: newEvent };
  }).then(async (result) => {
    // Persist statistics outside the SQL transaction (best-effort).
    // Match-level rows are kept in sync on every event so the dashboard
    // and reports stay accurate.
    try {
      await persistMatchStats(matchId);
      if (result.effects.matchEnded) {
        // Roll up tournament + career aggregates + mvp/spectators.
        await onMatchFinished(matchId);
      }
    } catch (err) {
      // Don't fail the API just because the side-effects failed.
      console.error('[stats-persistence] match=%s err=%s', matchId, err.message);
    }
    return result;
  });
}

// Substitution -----------------------------------------------------------

export async function substitute(matchId, { side, courtPlayerId, benchPlayerId }) {
  return sequelize.transaction(async (tx) => {
    const match = await Match.findByPk(matchId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!match) throw httpError(404, 'Match not found');
    if (match.status !== MATCH_STATUS.LIVE) throw httpError(400, 'Match is not LIVE');
    const set = await MatchSet.findOne({
      where: { matchId, setNumber: match.currentSetNumber },
      transaction: tx, lock: tx.LOCK.UPDATE,
    });
    if (!set || set.status !== SET_STATUS.LIVE) throw httpError(400, 'Set is not LIVE');

    const setState = setStateOf(set);
    let next;
    try {
      next = applySubInState(setState, side, courtPlayerId, benchPlayerId);
    } catch (e) {
      throw httpError(400, e.message);
    }
    set.lineupHome = next.lineup.home;
    set.lineupAway = next.lineup.away;
    set.subsUsedHome = next.subsUsed.home;
    set.subsUsedAway = next.subsUsed.away;
    await set.save({ transaction: tx });
    return { setNumber: set.setNumber, lineup: next.lineup, subsUsed: next.subsUsed };
  });
}

// Step-back: undo last event in current open rally (or last terminal event of
// a just-closed rally). Important for statisticians to correct mistakes.
export async function stepBackLast(matchId) {
  return sequelize.transaction(async (tx) => {
    const match = await Match.findByPk(matchId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!match) throw httpError(404, 'Match not found');
    if (match.status === MATCH_STATUS.FINISHED) {
      throw httpError(400, 'Cannot step back a finished match');
    }
    const set = await MatchSet.findOne({
      where: { matchId, setNumber: match.currentSetNumber },
      transaction: tx, lock: tx.LOCK.UPDATE,
    });
    if (!set) throw httpError(400, 'No active set');

    // Identify the most recent rally with at least one event.
    let rally = await Rally.findOne({ matchId, setNumber: set.setNumber, status: 'OPEN' });
    let prevRally = null;
    if (!rally || rally.events.length === 0) {
      // Find the previous closed rally
      prevRally = await Rally.findOne({
        matchId, setNumber: set.setNumber, status: 'CLOSED',
      }).sort({ rallyNumber: -1 });
      if (!prevRally) throw httpError(400, 'Nothing to undo');
      // Drop the empty open rally if any; reopen the closed one.
      if (rally && rally.events.length === 0) await rally.deleteOne();
      // Revert: pop terminal event, decrement score, restore lineup if rotation happened.
      const terminalEvent = prevRally.events[prevRally.events.length - 1];
      const wasSideOut = prevRally.servingSideAtStart !== prevRally.winnerSide;
      // Score
      const decSide = prevRally.winnerSide === 'HOME' ? 'home' : 'away';
      set[decSide === 'home' ? 'scoreHome' : 'scoreAway'] = Math.max(
        0, set[decSide === 'home' ? 'scoreHome' : 'scoreAway'] - 1
      );
      set.servingSide = prevRally.servingSideAtStart;
      // Reverse rotation if a side-out happened: rotate winner's lineup BACK by one.
      if (wasSideOut) {
        const key = prevRally.winnerSide === 'HOME' ? 'lineupHome' : 'lineupAway';
        const cur = set[key] || [];
        if (cur.length === 6) set[key] = [cur[5], cur[0], cur[1], cur[2], cur[3], cur[4]];
      }
      if (set.status === SET_STATUS.FINISHED) {
        set.status = SET_STATUS.LIVE;
        set.winnerSide = null;
        set.finishedAt = null;
        const sw = prevRally.winnerSide === 'HOME' ? 'setsWonHome' : 'setsWonAway';
        match[sw] = Math.max(0, match[sw] - 1);
        match.currentSetNumber = set.setNumber;
        if (match.status === MATCH_STATUS.FINISHED) {
          match.status = MATCH_STATUS.LIVE;
          match.winnerSide = null;
          match.finishedAt = null;
        }
        await match.save({ transaction: tx });
      }
      // Re-open prev rally and pop terminal event
      prevRally.status = 'OPEN';
      prevRally.winnerSide = undefined;
      prevRally.scoreAfter = undefined;
      prevRally.endedAt = undefined;
      prevRally.events.pop();
      await prevRally.save();
      await set.save({ transaction: tx });
      return { undone: terminalEvent, openRallyNumber: prevRally.rallyNumber };
    }

    // Otherwise, just pop the last non-terminal event from the open rally
    const popped = rally.events.pop();
    await rally.save();
    return { undone: popped, openRallyNumber: rally.rallyNumber };
  }).then(async (result) => {
    // Recompute match-level stat rows (step-back is idempotent at this layer).
    try {
      await persistMatchStats(matchId);
    } catch (err) {
      console.error('[stats-persistence step-back] match=%s err=%s', matchId, err.message);
    }
    return result;
  });
}

export { matchStateOf, setStateOf };
