// Pure functions: given current state + a new event, return the next state.
// Keeping this pure makes it trivial to unit-test all FIVB edge cases.

import {
  SIDE, opposite, isTerminal, resolvePointTo,
  checkSetEnd, checkMatchEnd, rotate, SUBS_PER_SET, PLAYERS_ON_COURT,
} from './rules';

// State shape ---------------------------------------------------------------
//
// matchState = {
//   status: 'LIVE' | 'FINISHED',
//   currentSetNumber: 1..5,
//   setsWon: { home, away },
//   winnerSide?: SIDE,
// }
//
// setState = {
//   setNumber, status: 'LIVE' | 'FINISHED',
//   score: { home, away },
//   servingSide: SIDE,
//   lineup: { home: [pid x6], away: [pid x6] },
//   subsUsed: { home, away },
//   winnerSide?: SIDE,
// }
//
// rallyState = {
//   rallyNumber, status: 'OPEN' | 'CLOSED',
//   events: [...],          // each: { sequence, type, result, actorSide, playerId, ... }
//   winnerSide?: SIDE,
// }

export function newRally(rallyNumber) {
  return { rallyNumber, status: 'OPEN', events: [] };
}

export function newSetState(setNumber, lineup, servingSide) {
  return {
    setNumber,
    status: 'LIVE',
    score: { home: 0, away: 0 },
    servingSide,
    lineup: { home: [...lineup.home], away: [...lineup.away] },
    subsUsed: { home: 0, away: 0 },
  };
}

// Append an event. Throws on invalid input. Returns the updated rallyState +
// derived effects (point award, set end, match end, rotation done).
export function applyEvent(matchState, setState, rallyState, rawEvent) {
  if (matchState.status !== 'LIVE') throw new Error('Match is not LIVE');
  if (setState.status !== 'LIVE') throw new Error('Set is not LIVE');
  if (rallyState.status !== 'OPEN') throw new Error('Rally is closed; open a new one');

  const event = {
    sequence: rallyState.events.length + 1,
    ...rawEvent,
    createdAt: rawEvent.createdAt || new Date().toISOString(),
  };
  if (!event.type) throw new Error('Event.type required');
  if (!event.actorSide || (event.actorSide !== SIDE.HOME && event.actorSide !== SIDE.AWAY)) {
    throw new Error('Event.actorSide must be HOME or AWAY');
  }

  const nextRally = { ...rallyState, events: [...rallyState.events, event] };

  // Non-terminal: rally continues, no scoring change.
  if (!isTerminal(event)) {
    return { matchState, setState, rallyState: nextRally, effects: { terminal: false } };
  }

  // Terminal: assign point.
  const winnerSide = resolvePointTo(event);
  if (!winnerSide) throw new Error('Terminal event but no resolvable winner');
  nextRally.status = 'CLOSED';
  nextRally.winnerSide = winnerSide;

  // Update set score.
  const nextScore = { ...setState.score };
  if (winnerSide === SIDE.HOME) nextScore.home += 1;
  else nextScore.away += 1;

  // Side-out: winner != serving side -> rotate winner, switch serve.
  let nextLineup = { home: setState.lineup.home, away: setState.lineup.away };
  let nextServing = setState.servingSide;
  let sideOut = false;
  if (winnerSide !== setState.servingSide) {
    sideOut = true;
    nextLineup = { ...nextLineup, [winnerSide.toLowerCase()]: rotate(nextLineup[winnerSide.toLowerCase()]) };
    nextServing = winnerSide;
  }

  // Check set end.
  const setEnd = checkSetEnd(nextScore, setState.setNumber);
  let nextSetState = {
    ...setState,
    score: nextScore,
    servingSide: nextServing,
    lineup: nextLineup,
  };
  let nextMatchState = matchState;
  let matchEnd = { ended: false };

  if (setEnd.ended) {
    nextSetState = { ...nextSetState, status: 'FINISHED', winnerSide: setEnd.winnerSide };
    const nextSetsWon = { ...matchState.setsWon };
    if (setEnd.winnerSide === SIDE.HOME) nextSetsWon.home += 1;
    else nextSetsWon.away += 1;
    matchEnd = checkMatchEnd(nextSetsWon);
    nextMatchState = {
      ...matchState,
      setsWon: nextSetsWon,
      status: matchEnd.ended ? 'FINISHED' : 'LIVE',
      winnerSide: matchEnd.ended ? matchEnd.winnerSide : matchState.winnerSide,
      currentSetNumber: matchEnd.ended ? matchState.currentSetNumber : matchState.currentSetNumber + 1,
    };
  }

  return {
    matchState: nextMatchState,
    setState: nextSetState,
    rallyState: nextRally,
    effects: {
      terminal: true,
      pointTo: winnerSide,
      sideOut,
      setEnded: setEnd.ended,
      setWinner: setEnd.winnerSide,
      matchEnded: matchEnd.ended,
      matchWinner: matchEnd.winnerSide,
    },
  };
}

// Substitution: swap a court player for a bench player.
// FIVB: 6 subs per team per set. Throws if limit exceeded.
// Returns updated setState.
//
// (Note: FIVB also has a "return-once" rule — the substituted player can re-enter
// only by swapping with the same player who replaced them. This is a known v1
// simplification and tracked as TODO.)
export function applySubstitution(setState, side, courtPlayerId, benchPlayerId) {
  const sideKey = side.toLowerCase();
  const lineup = setState.lineup[sideKey];
  const idx = lineup.indexOf(courtPlayerId);
  if (idx === -1) throw new Error('Court player not in lineup');
  if (lineup.includes(benchPlayerId)) throw new Error('Bench player is already on court');
  if (setState.subsUsed[sideKey] >= SUBS_PER_SET) {
    throw new Error(`Substitution limit reached (${SUBS_PER_SET})`);
  }
  const nextLineup = [...lineup];
  nextLineup[idx] = benchPlayerId;
  return {
    ...setState,
    lineup: { ...setState.lineup, [sideKey]: nextLineup },
    subsUsed: { ...setState.subsUsed, [sideKey]: setState.subsUsed[sideKey] + 1 },
  };
}

// Step-back: undo the most recent event in the rally. If the rally was closed
// by that event, we re-open it and revert the score/rotation/set/match
// transitions. This is intentionally restricted to the *last* event for sanity.
//
// For correctness, callers should always re-derive setState/matchState from the
// rally history rather than mutate; this function is a convenience for the
// last event only.
export function stepBack(matchState, setState, rallyState, prevSetState, prevMatchState) {
  if (rallyState.events.length === 0) throw new Error('No events to undo');
  const events = rallyState.events.slice(0, -1);
  return {
    matchState: prevMatchState,
    setState: prevSetState,
    rallyState: { ...rallyState, status: 'OPEN', winnerSide: undefined, events },
  };
}
