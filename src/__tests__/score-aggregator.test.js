import {
  SIDE, opposite, rotate, checkSetEnd, checkMatchEnd, isTerminal, resolvePointTo,
  setTarget, SUBS_PER_SET,
} from '../domain/rules';
import {
  applyEvent, applySubstitution, newRally, newSetState,
} from '../domain/score-aggregator';

const startingLineup = () => ({
  home: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
  away: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
});

const freshMatch = () => ({
  status: 'LIVE',
  currentSetNumber: 1,
  setsWon: { home: 0, away: 0 },
});

describe('rules.rotate', () => {
  test('rotates positions 2-6,1', () => {
    expect(rotate(['1', '2', '3', '4', '5', '6'])).toEqual(['2', '3', '4', '5', '6', '1']);
  });
  test('throws on bad lineup', () => {
    expect(() => rotate(['a', 'b'])).toThrow();
  });
});

describe('rules.checkSetEnd', () => {
  test('not ended at 24-23', () => {
    expect(checkSetEnd({ home: 24, away: 23 }, 1)).toEqual({ ended: false });
  });
  test('not ended at 25-24 (no 2-point margin)', () => {
    expect(checkSetEnd({ home: 25, away: 24 }, 1)).toEqual({ ended: false });
  });
  test('ended at 25-23', () => {
    expect(checkSetEnd({ home: 25, away: 23 }, 1)).toEqual({ ended: true, winnerSide: SIDE.HOME });
  });
  test('extended set: ended only at 27-25', () => {
    expect(checkSetEnd({ home: 26, away: 25 }, 1)).toEqual({ ended: false });
    expect(checkSetEnd({ home: 27, away: 25 }, 1)).toEqual({ ended: true, winnerSide: SIDE.HOME });
  });
  test('5th set target is 15', () => {
    expect(setTarget(5)).toBe(15);
    expect(checkSetEnd({ home: 15, away: 13 }, 5)).toEqual({ ended: true, winnerSide: SIDE.HOME });
    expect(checkSetEnd({ home: 15, away: 14 }, 5)).toEqual({ ended: false });
    expect(checkSetEnd({ home: 16, away: 14 }, 5)).toEqual({ ended: true, winnerSide: SIDE.HOME });
  });
});

describe('rules.checkMatchEnd', () => {
  test('best of 5', () => {
    expect(checkMatchEnd({ home: 2, away: 1 })).toEqual({ ended: false });
    expect(checkMatchEnd({ home: 3, away: 0 })).toEqual({ ended: true, winnerSide: SIDE.HOME });
    expect(checkMatchEnd({ home: 2, away: 3 })).toEqual({ ended: true, winnerSide: SIDE.AWAY });
  });
});

describe('rules.isTerminal & resolvePointTo', () => {
  const e = (over) => ({ type: 'ATTACK', result: 'KILL', actorSide: SIDE.HOME, ...over });
  test('attack KILL is terminal, points to actor', () => {
    expect(isTerminal(e())).toBe(true);
    expect(resolvePointTo(e())).toBe(SIDE.HOME);
  });
  test('attack ERROR points to opponent', () => {
    expect(resolvePointTo(e({ result: 'ERROR' }))).toBe(SIDE.AWAY);
  });
  test('attack BLOCKED points to opponent', () => {
    expect(resolvePointTo(e({ result: 'BLOCKED' }))).toBe(SIDE.AWAY);
  });
  test('serve ACE wins for actor', () => {
    expect(resolvePointTo({ type: 'SERVE', result: 'ACE', actorSide: SIDE.AWAY })).toBe(SIDE.AWAY);
  });
  test('serve ERROR loses for actor', () => {
    expect(resolvePointTo({ type: 'SERVE', result: 'ERROR', actorSide: SIDE.AWAY })).toBe(SIDE.HOME);
  });
  test('block STUFF wins for blocker', () => {
    expect(resolvePointTo({ type: 'BLOCK', result: 'STUFF', actorSide: SIDE.HOME })).toBe(SIDE.HOME);
  });
  test('BHE always loses for actor', () => {
    expect(resolvePointTo({ type: 'BHE', result: 'ERROR', actorSide: SIDE.HOME })).toBe(SIDE.AWAY);
  });
  test('reception GOOD is non-terminal', () => {
    expect(isTerminal({ type: 'RECEPTION', result: 'GOOD' })).toBe(false);
  });
  test('attack IN_PLAY is non-terminal', () => {
    expect(isTerminal({ type: 'ATTACK', result: 'IN_PLAY' })).toBe(false);
  });
});

describe('applyEvent — point award + side-out + rotation', () => {
  test('home was serving and wins rally on KILL: NO rotation, score 1-0', () => {
    const matchState = freshMatch();
    const setState = newSetState(1, startingLineup(), SIDE.HOME);
    const rallyState = newRally(1);
    const out = applyEvent(matchState, setState, rallyState, {
      type: 'ATTACK', result: 'KILL', actorSide: SIDE.HOME, playerId: 'H4',
    });
    expect(out.effects.pointTo).toBe(SIDE.HOME);
    expect(out.effects.sideOut).toBe(false);
    expect(out.setState.score).toEqual({ home: 1, away: 0 });
    expect(out.setState.servingSide).toBe(SIDE.HOME);
    expect(out.setState.lineup.home).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  });

  test('away was serving, home wins rally on KILL: SIDE-OUT, home rotates, home now serves', () => {
    const matchState = freshMatch();
    const setState = newSetState(1, startingLineup(), SIDE.AWAY);
    const rallyState = newRally(1);
    const out = applyEvent(matchState, setState, rallyState, {
      type: 'ATTACK', result: 'KILL', actorSide: SIDE.HOME, playerId: 'H4',
    });
    expect(out.effects.pointTo).toBe(SIDE.HOME);
    expect(out.effects.sideOut).toBe(true);
    expect(out.setState.score).toEqual({ home: 1, away: 0 });
    expect(out.setState.servingSide).toBe(SIDE.HOME);
    expect(out.setState.lineup.home).toEqual(['H2', 'H3', 'H4', 'H5', 'H6', 'H1']);
    expect(out.setState.lineup.away).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
  });

  test('home serving, home BHE: away gets point AND side-out + rotation', () => {
    const matchState = freshMatch();
    const setState = newSetState(1, startingLineup(), SIDE.HOME);
    const rallyState = newRally(1);
    const out = applyEvent(matchState, setState, rallyState, {
      type: 'BHE', result: 'ERROR', actorSide: SIDE.HOME, playerId: 'H3',
    });
    expect(out.effects.pointTo).toBe(SIDE.AWAY);
    expect(out.effects.sideOut).toBe(true);
    expect(out.setState.score).toEqual({ home: 0, away: 1 });
    expect(out.setState.servingSide).toBe(SIDE.AWAY);
    expect(out.setState.lineup.away).toEqual(['A2', 'A3', 'A4', 'A5', 'A6', 'A1']);
  });

  test('non-terminal event leaves rally OPEN', () => {
    const matchState = freshMatch();
    const setState = newSetState(1, startingLineup(), SIDE.HOME);
    const rallyState = newRally(1);
    const out = applyEvent(matchState, setState, rallyState, {
      type: 'SERVE', result: 'IN', actorSide: SIDE.HOME, playerId: 'H1',
    });
    expect(out.effects.terminal).toBe(false);
    expect(out.rallyState.status).toBe('OPEN');
    expect(out.rallyState.events).toHaveLength(1);
    expect(out.setState.score).toEqual({ home: 0, away: 0 });
  });

  test('throws if event applied after rally closed', () => {
    const matchState = freshMatch();
    const setState = newSetState(1, startingLineup(), SIDE.HOME);
    const rallyState = newRally(1);
    const out1 = applyEvent(matchState, setState, rallyState, {
      type: 'ATTACK', result: 'KILL', actorSide: SIDE.HOME, playerId: 'H4',
    });
    expect(() =>
      applyEvent(out1.matchState, out1.setState, out1.rallyState, {
        type: 'ATTACK', result: 'KILL', actorSide: SIDE.HOME, playerId: 'H4',
      })
    ).toThrow(/Rally is closed/);
  });
});

describe('applyEvent — set end and match end', () => {
  function play(matchState, setState, side, count) {
    let m = matchState;
    let s = setState;
    for (let i = 0; i < count; i++) {
      const r = newRally(s.score.home + s.score.away + 1);
      const out = applyEvent(m, s, r, {
        type: 'ATTACK', result: 'KILL', actorSide: side, playerId: side === SIDE.HOME ? 'H4' : 'A4',
      });
      m = out.matchState;
      s = out.setState;
      if (s.status === 'FINISHED') break;
    }
    return { m, s };
  }

  test('set 1 ends at 25-0, home wins set, currentSetNumber bumps to 2', () => {
    let m = freshMatch();
    let s = newSetState(1, startingLineup(), SIDE.HOME);
    ({ m, s } = play(m, s, SIDE.HOME, 25));
    expect(s.status).toBe('FINISHED');
    expect(s.winnerSide).toBe(SIDE.HOME);
    expect(s.score).toEqual({ home: 25, away: 0 });
    expect(m.setsWon).toEqual({ home: 1, away: 0 });
    expect(m.status).toBe('LIVE');
    expect(m.currentSetNumber).toBe(2);
  });

  test('match ends 3-0 and status FINISHED', () => {
    let m = freshMatch();
    for (let setN = 1; setN <= 3; setN++) {
      let s = newSetState(setN, startingLineup(), SIDE.HOME);
      ({ m, s } = play(m, s, SIDE.HOME, 25));
    }
    expect(m.status).toBe('FINISHED');
    expect(m.setsWon).toEqual({ home: 3, away: 0 });
    expect(m.winnerSide).toBe(SIDE.HOME);
  });

  test('5th set goes to 15 not 25', () => {
    let m = { ...freshMatch(), currentSetNumber: 5, setsWon: { home: 2, away: 2 } };
    let s = newSetState(5, startingLineup(), SIDE.HOME);
    ({ m, s } = play(m, s, SIDE.HOME, 15));
    expect(s.status).toBe('FINISHED');
    expect(s.score).toEqual({ home: 15, away: 0 });
    expect(m.status).toBe('FINISHED');
    expect(m.setsWon).toEqual({ home: 3, away: 2 });
  });
});

describe('applySubstitution — FIVB 6/set limit', () => {
  test('valid sub swaps player and increments counter', () => {
    let s = newSetState(1, startingLineup(), SIDE.HOME);
    s = applySubstitution(s, SIDE.HOME, 'H3', 'H99');
    expect(s.lineup.home).toEqual(['H1', 'H2', 'H99', 'H4', 'H5', 'H6']);
    expect(s.subsUsed.home).toBe(1);
    expect(s.subsUsed.away).toBe(0);
  });
  test('throws when court player not on court', () => {
    let s = newSetState(1, startingLineup(), SIDE.HOME);
    expect(() => applySubstitution(s, SIDE.HOME, 'H99', 'H100')).toThrow(/not in lineup/);
  });
  test('throws when bench player already on court', () => {
    let s = newSetState(1, startingLineup(), SIDE.HOME);
    expect(() => applySubstitution(s, SIDE.HOME, 'H3', 'H4')).toThrow(/already on court/);
  });
  test(`enforces ${SUBS_PER_SET}/set limit`, () => {
    let s = newSetState(1, startingLineup(), SIDE.HOME);
    for (let i = 1; i <= SUBS_PER_SET; i++) {
      s = applySubstitution(s, SIDE.HOME, s.lineup.home[0], `BENCH${i}`);
    }
    expect(s.subsUsed.home).toBe(SUBS_PER_SET);
    expect(() => applySubstitution(s, SIDE.HOME, s.lineup.home[0], 'BENCHX'))
      .toThrow(/limit reached/);
  });
});

describe('rules.opposite', () => {
  test('flips sides', () => {
    expect(opposite(SIDE.HOME)).toBe(SIDE.AWAY);
    expect(opposite(SIDE.AWAY)).toBe(SIDE.HOME);
  });
});
