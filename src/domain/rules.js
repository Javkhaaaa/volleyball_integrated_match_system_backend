// FIVB volleyball rules and event taxonomy.

export const SIDE = Object.freeze({ HOME: 'HOME', AWAY: 'AWAY' });

export function opposite(side) {
  return side === SIDE.HOME ? SIDE.AWAY : SIDE.HOME;
}

export const SETS_TO_WIN_MATCH = 3;
export const REGULAR_SET_TARGET = 25;
export const DECIDING_SET_TARGET = 15;
export const WIN_BY_MARGIN = 2;
export const SUBS_PER_SET = 6;        // FIVB
export const TIMEOUTS_PER_SET = 2;
export const PLAYERS_ON_COURT = 6;

export function setTarget(setNumber) {
  return setNumber >= 5 ? DECIDING_SET_TARGET : REGULAR_SET_TARGET;
}

// Event taxonomy --------------------------------------------------------------
//
//   SERVE      -> ACE (terminal, actor wins) | ERROR (terminal, opp wins)
//                | IN (non-terminal — rally continues)
//   RECEPTION  -> GOOD (1-3 quality, non-terminal) | ERROR (terminal, opp wins)
//   SET        -> GOOD (non-terminal) | ERROR/BHE (terminal, opp wins)
//   ATTACK     -> KILL (terminal, actor wins) | ERROR (terminal, opp wins)
//                | BLOCKED (terminal, opp wins) | IN_PLAY (non-terminal)
//   BLOCK      -> STUFF (terminal, actor wins) | ERROR (terminal, opp wins)
//                | TOUCH (non-terminal)
//   DIG        -> GOOD (non-terminal) | ERROR (non-terminal — the kill on prior
//                event already terminated; dig error is informational)
//   BHE        -> always terminal, opp wins (ball-handling: lift, double, etc.)
//
// "Actor" = the team/player who committed the action. "Opponent" = the other side.
// Terminal events end the rally and award one point to the rally winner.

export const EVENT_TYPES = Object.freeze({
  SERVE: 'SERVE',
  RECEPTION: 'RECEPTION',
  SET: 'SET',
  ATTACK: 'ATTACK',
  BLOCK: 'BLOCK',
  DIG: 'DIG',
  BHE: 'BHE',
});

const TERMINAL_RESULTS = {
  SERVE: { ACE: 'ACTOR', ERROR: 'OPPONENT' },
  RECEPTION: { ERROR: 'OPPONENT' },
  SET: { ERROR: 'OPPONENT' },
  ATTACK: { KILL: 'ACTOR', ERROR: 'OPPONENT', BLOCKED: 'OPPONENT' },
  BLOCK: { STUFF: 'ACTOR', ERROR: 'OPPONENT' },
  BHE: { ERROR: 'OPPONENT' },
};

export function isTerminal(event) {
  const map = TERMINAL_RESULTS[event.type];
  if (!map) return false;
  return Boolean(map[event.result]);
}

// Returns the side that wins the rally if `event` is terminal, else null.
export function resolvePointTo(event) {
  const map = TERMINAL_RESULTS[event.type];
  if (!map) return null;
  const direction = map[event.result];
  if (!direction) return null;
  if (direction === 'ACTOR') return event.actorSide;
  return opposite(event.actorSide);
}

// ----------------------------------------------------------------------------
// Set-end check.
// Returns { ended: bool, winnerSide?: SIDE }
export function checkSetEnd(score, setNumber) {
  const target = setTarget(setNumber);
  const { home, away } = score;
  if (home >= target && home - away >= WIN_BY_MARGIN) {
    return { ended: true, winnerSide: SIDE.HOME };
  }
  if (away >= target && away - home >= WIN_BY_MARGIN) {
    return { ended: true, winnerSide: SIDE.AWAY };
  }
  return { ended: false };
}

// Match-end check based on sets won.
export function checkMatchEnd(setsWon) {
  if (setsWon.home >= SETS_TO_WIN_MATCH) return { ended: true, winnerSide: SIDE.HOME };
  if (setsWon.away >= SETS_TO_WIN_MATCH) return { ended: true, winnerSide: SIDE.AWAY };
  return { ended: false };
}

// Rotate a lineup: players in positions 2,3,4,5,6,1 -> 1,2,3,4,5,6.
// Position 1 is back-right (server). After rotation, the new player in
// position 1 becomes the next server.
export function rotate(lineup) {
  if (!Array.isArray(lineup) || lineup.length !== PLAYERS_ON_COURT) {
    throw new Error(`rotate(): lineup must be array of ${PLAYERS_ON_COURT} player IDs`);
  }
  const [p1, p2, p3, p4, p5, p6] = lineup;
  return [p2, p3, p4, p5, p6, p1];
}
