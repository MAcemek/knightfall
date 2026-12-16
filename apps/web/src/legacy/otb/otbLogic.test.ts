import { describe, expect, it } from 'vitest';
import { parsePgnGame } from '@knightfall/core';
import { DEFAULT_SPECS, initialClock, type ClockSpec } from '../clocks/clockLogic.ts';
import { resultText } from '../game/gameLogic.ts';
import { displayFen, VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import {
  applyOtbMove, cleanNames, drawOtb, dropUci, flaggedOtb, orientationFor, otbLive, otbPgn, otbPosition, otbTimeToFlag, pauseOtb, resignOtb,
  resumeOtb, sanitizeOtbGame, startOtb, takeBackOtb, timeOutOtb, toSavedOtb, turnOf, uciFromBoard, upsideDownFor, type OtbGame,
} from './otbLogic.ts';

const T0 = 1_700_000_000_000;
const INC: ClockSpec = { kind: 'increment', base: 60_000, inc: 2000 };

function fresh(clock: ClockSpec | null = null, flip = true, variant: VariantKey = 'standard', startFen?: string): OtbGame {
  return startOtb({ id: 'g1', now: T0, variant, clock, flip, startFen, chess960Index: 518 });
}

/** Play uci moves `step` ms apart, starting at `t`. */
function play(g: OtbGame, ucis: string[], step = 1000, t = T0): OtbGame {
  let cur = g;
  for (const u of ucis) {
    t += step;
    const r = applyOtbMove(cur, u, t);
    if (r.kind !== 'moved') throw new Error(`move ${u} was ${r.kind}`);
    cur = r.state;
  }
  return cur;
}

const FOOLS = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

describe('starting', () => {
  it('starts every variant from its own start position', () => {
    for (const v of VARIANTS) {
      const g = fresh(null, true, v.key);
      expect(g).toMatchObject({ variant: v.key, status: 'playing', result: null, turnStartedAt: null });
      expect(displayFen(otbPosition(g)).split(' ')[1]).toBe('w');
    }
    expect(fresh(null, true, 'crazyhouse').startFen).toContain('[');
  });

  it('keeps names short and falls back to White and Black', () => {
    expect(fresh().names).toEqual({ w: 'White', b: 'Black' });
    expect(cleanNames({ w: '  Ada  ', b: '' })).toEqual({ w: 'Ada', b: 'Black' });
    expect(cleanNames({ w: 'x'.repeat(40), b: 5 }).w).toHaveLength(20);
    expect(cleanNames(null)).toEqual({ w: 'White', b: 'Black' });
  });

  it('a Chess960 game stores its start position', () => {
    const g = fresh(null, true, 'chess960');
    expect(g.startFen.startsWith('rnbqkbnr/pppppppp')).toBe(true); // index 518 is the usual arrangement
    expect(play(g, ['e2e4']).moves).toHaveLength(1);
  });
});

describe('a game without a clock', () => {
  it('never flags and never runs a clock', () => {
    const g = play(fresh(), ['e2e4', 'e7e5']);
    expect(g.turnStartedAt).toBeNull();
    expect(flaggedOtb(g, T0 + 10 ** 9)).toBeNull();
    expect(otbLive(g, T0 + 10 ** 9)).toEqual({ w: 0, b: 0, delayLeft: 0 });
    expect(g.moves[0].clock).toBeUndefined();
    expect(otbTimeToFlag(g, T0)).toBeNull();
  });
});

describe('an increment clock', () => {
  it("does not start White's clock before the first move and keeps the base after it", () => {
    const g = fresh(INC);
    expect(otbLive(g, T0 + 50_000)).toMatchObject({ w: 60_000, b: 60_000 });
    expect(flaggedOtb(g, T0 + 10 ** 9)).toBeNull();
    const g1 = play(g, ['e2e4'], 30_000);
    expect(g1.clockState.w).toBe(60_000);
    expect(g1.moves[0].clock?.w).toBe(60_000);
    expect(g1.turnStartedAt).toBe(T0 + 30_000);
    expect(otbLive(g1, T0 + 35_000)).toMatchObject({ w: 60_000, b: 55_000 });
  });

  it('adds the increment after later moves', () => {
    const g = play(fresh(INC), ['e2e4', 'e7e5', 'g1f3'], 5000);
    // Black spent 5 s and got 2 s back, White spent 5 s on move two and got 2 s back.
    expect(g.moves[1].clock?.b).toBe(57_000);
    expect(g.moves[2].clock?.w).toBe(57_000);
  });

  it('flags a side that ran out and plays a time win', () => {
    const g = play(fresh(INC), ['e2e4'], 1000);
    expect(flaggedOtb(g, T0 + 1000 + 60_000)).toBe('b');
    const r = applyOtbMove(g, 'e7e5', T0 + 1000 + 61_000);
    expect(r.kind).toBe('flagged');
    expect(r.state).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'timeout' } });
    expect(resultText(r.state.result!)).toBe('White won on time');
    expect(r.state.clockState.b).toBe(0);
  });

  it('pauses and resumes the running clock', () => {
    const g = play(fresh(INC), ['e2e4'], 1000);
    const p = pauseOtb(g, T0 + 11_000);
    expect(p.status).toBe('paused');
    expect(p.clockState.b).toBe(50_000);
    expect(applyOtbMove(p, 'e7e5', T0 + 12_000).kind).toBe('illegal');
    const r = resumeOtb(p, T0 + 100_000);
    expect(r.status).toBe('playing');
    expect(otbLive(r, T0 + 105_000).b).toBe(45_000);
  });

  it('resumes a game with no moves without starting a clock', () => {
    const p = pauseOtb(fresh(INC), T0 + 5000);
    expect(resumeOtb(p, T0 + 9000).turnStartedAt).toBeNull();
  });

  it('does not pause a game without a clock', () => {
    const g = fresh();
    expect(pauseOtb(g, T0)).toBe(g);
  });
});

describe('the other clocks', () => {
  it('sudden death adds nothing', () => {
    const g = play(fresh({ kind: 'sudden', base: 60_000 }), ['e2e4', 'e7e5', 'g1f3'], 5000);
    expect(g.moves[1].clock?.b).toBe(55_000);
    expect(g.moves[2].clock?.w).toBe(55_000);
  });

  it('handicap gives each side its own time and increment', () => {
    const spec: ClockSpec = { kind: 'handicap', w: { base: 120_000, inc: 0 }, b: { base: 60_000, inc: 3000 } };
    const g0 = fresh(spec);
    expect(otbLive(g0, T0)).toMatchObject({ w: 120_000, b: 60_000 });
    const g = play(g0, ['e2e4', 'e7e5', 'g1f3'], 5000);
    expect(g.moves[1].clock?.b).toBe(58_000);
    expect(g.moves[2].clock?.w).toBe(115_000);
  });

  it('simple delay: nothing is spent inside the delay, and a flag comes only after the delay plus the time', () => {
    const spec: ClockSpec = { kind: 'delay', base: 10_000, delay: 3000 };
    const g = play(fresh(spec), ['e2e4'], 1000);
    const turn = T0 + 1000;
    expect(otbLive(g, turn + 1000)).toMatchObject({ b: 10_000, delayLeft: 2000 });
    expect(otbLive(g, turn + 5000)).toMatchObject({ b: 8000, delayLeft: 0 });
    expect(flaggedOtb(g, turn + 12_999)).toBeNull();
    expect(flaggedOtb(g, turn + 13_000)).toBe('b');
    expect(otbTimeToFlag(g, turn + 1000)).toBe(12_000);
    // A move inside the delay costs nothing.
    expect(applyOtbMove(g, 'e7e5', turn + 2000)).toMatchObject({ kind: 'moved', state: { clockState: { b: 10_000 } } });
    // A move at 12.9 s is late by no time at all and leaves 0.1 s.
    expect(applyOtbMove(g, 'e7e5', turn + 12_900)).toMatchObject({ kind: 'moved', state: { clockState: { b: 100 } } });
    expect(applyOtbMove(g, 'e7e5', turn + 13_000).kind).toBe('flagged');
  });

  it('Bronstein gives back the time used, up to the delay', () => {
    const spec: ClockSpec = { kind: 'bronstein', base: 10_000, delay: 3000 };
    const g = play(fresh(spec), ['e2e4'], 1000);
    expect(applyOtbMove(g, 'e7e5', T0 + 1000 + 2000)).toMatchObject({ state: { clockState: { b: 10_000 } } });
    expect(applyOtbMove(g, 'e7e5', T0 + 1000 + 5000)).toMatchObject({ state: { clockState: { b: 8000 } } });
  });

  it('hourglass hands the time you use to the opponent, and only your own clock flags you', () => {
    const spec: ClockSpec = { kind: 'hourglass', base: 60_000 };
    const g = play(fresh(spec), ['e2e4'], 1000);
    const turn = T0 + 1000;
    expect(otbLive(g, turn + 2500)).toMatchObject({ b: 57_500, w: 62_500 });
    const g2 = play(g, ['e7e5'], 4000, turn);
    expect(g2.moves[1].clock).toMatchObject({ w: 64_000, b: 56_000 });
    expect(flaggedOtb(g, turn + 59_999)).toBeNull();
    expect(flaggedOtb(g, turn + 60_000)).toBe('b');
    expect(pauseOtb(g, turn + 4000).clockState).toMatchObject({ w: 64_000, b: 56_000 });
  });

  it('a stage clock counts moves, adds time at the end of a stage and shows the moves left', () => {
    const spec: ClockSpec = { kind: 'stage', stages: [{ time: 60_000, moves: 2 }, { time: 30_000, moves: null }], inc: 1000 };
    const g1 = play(fresh(spec), ['e2e4'], 1000);
    expect(g1.moves[0].clock).toMatchObject({ w: 60_000, movesLeft: { w: 1, b: 2 } });
    const g2 = play(g1, ['e7e5'], 1000, T0 + 1000);
    expect(g2.moves[1].clock).toMatchObject({ b: 60_000, movesLeft: { w: 1, b: 1 } });
    const g3 = play(g2, ['g1f3'], 1000, T0 + 2000);
    // 60 s - 1 s + 1 s increment + the 30 s of the next stage.
    expect(g3.moves[2].clock).toMatchObject({ w: 90_000, stage: { w: 1, b: 0 }, movesLeft: { w: null, b: 1 } });
  });
});

describe('take back', () => {
  const SPECS: ClockSpec[] = [
    DEFAULT_SPECS.sudden,
    DEFAULT_SPECS.increment,
    DEFAULT_SPECS.handicap,
    { kind: 'delay', base: 60_000, delay: 2000 },
    { kind: 'bronstein', base: 60_000, delay: 2000 },
    { kind: 'hourglass', base: 60_000 },
    { kind: 'stage', stages: [{ time: 60_000, moves: 1 }, { time: 20_000, moves: 1 }, { time: 10_000, moves: null }], inc: 500 },
  ];

  for (const spec of SPECS) {
    it(`restores the exact clock state (${spec.kind})`, () => {
      const g = play(fresh(spec), ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 3300);
      const t = T0 + 4 * 3300 + 7000;
      const one = takeBackOtb(g, t);
      expect(one.moves).toHaveLength(3);
      expect(one.clockState).toEqual(g.moves[2].clock);
      expect(one).toMatchObject({ turnStartedAt: t, status: 'playing' });
      expect(turnOf(one)).toBe('b');
      const two = takeBackOtb(one, t + 1000);
      expect(two.clockState).toEqual(g.moves[1].clock);
      const three = takeBackOtb(two, t + 2000);
      expect(three.clockState).toEqual(g.moves[0].clock);
      const zero = takeBackOtb(three, t + 3000);
      expect(zero.clockState).toEqual(initialClock(spec));
      expect(zero.turnStartedAt).toBeNull();
      // And the game goes on from there.
      expect(applyOtbMove(zero, 'd2d4', t + 4000).kind).toBe('moved');
    });
  }

  it('works without a clock and does nothing with no moves or after the end', () => {
    const g = play(fresh(), ['e2e4', 'e7e5']);
    expect(takeBackOtb(g, T0).moves).toHaveLength(1);
    const empty = fresh();
    expect(takeBackOtb(empty, T0)).toBe(empty);
    const over = play(fresh(), FOOLS);
    expect(takeBackOtb(over, T0)).toBe(over);
  });

  it('takes back a drop and the capture before it in crazyhouse', () => {
    const g = play(fresh(null, true, 'crazyhouse'), ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'P@e4']);
    expect(otbPosition(g).pockets?.w.p).toBe(0);
    const back = takeBackOtb(g, T0);
    expect(otbPosition(back).pockets?.w.p).toBe(1);
  });
});

describe('endings', () => {
  it("fool's mate is a win for Black by checkmate", () => {
    const g = play(fresh(), FOOLS);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'b', reason: 'checkmate' } });
    expect(resultText(g.result!)).toBe('Black won by checkmate');
  });

  it('rejects illegal moves and moves after the end', () => {
    const g = fresh();
    expect(applyOtbMove(g, 'e2e5', T0).kind).toBe('illegal');
    const over = play(g, FOOLS);
    expect(applyOtbMove(over, 'a2a3', T0 + 10 ** 6).kind).toBe('illegal');
  });

  it('resign and draw by agreement', () => {
    const g = play(fresh(INC), ['e2e4', 'e7e5'], 1000);
    const w = resignOtb(g, 'w', T0 + 5000);
    expect(w).toMatchObject({ status: 'over', result: { winner: 'b', reason: 'resign' } });
    expect(resultText(w.result!)).toBe('White resigned. Black won');
    expect(resultText(resignOtb(g, 'b', T0).result!)).toBe('Black resigned. White won');
    const d = drawOtb(g, T0 + 5000);
    expect(d.result).toEqual({ winner: null, reason: 'agreed' });
    expect(resultText(d.result!)).toBe('Draw by agreement');
  });

  it('a flag with mating material left is a win on time, and the flagged clock shows zero', () => {
    const g = play(fresh(INC), ['e2e4'], 1000);
    const o = timeOutOtb(g, 'b', T0 + 61_000);
    expect(o).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'timeout' } });
    expect(o.clockState.b).toBe(0);
  });

  it('a flag against a bare king is a draw', () => {
    const g = fresh(INC, true, 'standard', '4k3/8/8/8/8/8/8/K6q w - - 0 1');
    expect(timeOutOtb(g, 'b', T0).result).toEqual({ winner: null, reason: 'timeoutDraw' });
  });

  it('threefold repetition is a draw', () => {
    const g = play(fresh(), ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
    expect(g).toMatchObject({ status: 'over', result: { winner: null, reason: 'repetition' } });
  });

  it('atomic: a capture that blows up the enemy king wins', () => {
    const g = play(fresh(null, true, 'atomic'), ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'explosion' } });
  });

  it('king of the hill: the king reaching the centre wins', () => {
    const g = play(fresh(null, true, 'kingOfTheHill'), ['e2e3', 'e7e6', 'e1e2', 'e8e7', 'e2f3', 'e7f6', 'f3e4']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'kingInCenter' } });
  });

  it('three-check: the third check wins even though the checked king could capture', () => {
    const g = play(fresh(null, true, 'threeCheck'), ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'c4f7', 'e8f7', 'd1h5', 'f7e7', 'h5e5']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'threeChecks' } });
    expect(otbPosition(g).checksLeft).toEqual({ w: 0, b: 3 });
  });

  it('racing kings: reaching the eighth rank wins when the other king cannot follow', () => {
    const g = play(fresh(null, true, 'racingKings', '8/6K1/8/8/8/8/3k4/8 w - - 0 1'), ['g7g8']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'w', reason: 'raceWon' } });
  });

  it('antichess: losing every piece wins', () => {
    const g = play(fresh(null, true, 'antichess', '8/8/8/8/8/p7/1P6/8 w - - 0 1'), ['b2a3']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'b' } });
  });

  it('horde: capturing the last horde piece wins', () => {
    const g = play(fresh(null, true, 'horde', '4k3/8/8/8/8/p7/1P6/8 b - - 0 1'), ['a3b2']);
    expect(g).toMatchObject({ status: 'over', result: { winner: 'b', reason: 'hordeDestroyed' } });
  });

  it('crazyhouse: a captured piece can be dropped, and the drop is stored as typed on the board', () => {
    const g = play(fresh(null, true, 'crazyhouse'), ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
    expect(otbPosition(g).pockets?.w.p).toBe(1);
    const r = applyOtbMove(g, dropUci('p', 'e4'), T0 + 10_000);
    expect(r.kind).toBe('moved');
    if (r.kind !== 'moved') return;
    expect(r.state.moves[4]).toMatchObject({ uci: 'P@e4', san: 'P@e4' });
    expect(applyOtbMove(g, 'Q@e4', T0).kind).toBe('illegal');
  });
});

describe('moves from the board', () => {
  it('turns a gesture into the stored form', () => {
    const g = fresh();
    expect(uciFromBoard(g, 'e2e4')).toBe('e2e4');
    expect(uciFromBoard(g, 'e2e5')).toBeNull();
    expect(uciFromBoard(g, 'junk')).toBeNull();
  });

  it('a Chess960 castle is stored as king takes rook, and the board gesture is understood', () => {
    const g = fresh(null, true, 'chess960', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(uciFromBoard(g, 'e1g1')).toBe('e1h1');
    expect(applyOtbMove(g, 'e1h1', T0).kind).toBe('moved');
  });

  it('a promotion needs its piece', () => {
    const g = fresh(null, true, 'standard', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(uciFromBoard(g, 'a7a8')).toBeNull();
    expect(uciFromBoard(g, 'a7a8q')).toBe('a7a8q');
  });
});

describe('orientation', () => {
  it('turns to the side to move when the board turns, otherwise White at the bottom', () => {
    const g = play(fresh(null, true), ['e2e4']);
    expect(orientationFor(g, false)).toBe('black');
    expect(orientationFor(g, true)).toBe('white');
    const still = play(fresh(null, false), ['e2e4']);
    expect(orientationFor(still, false)).toBe('white');
    expect(orientationFor(still, true)).toBe('black');
    expect(orientationFor(fresh(null, true), false)).toBe('white');
  });
});

describe('saving', () => {
  const roundTrip = (g: OtbGame, now = T0 + 99_000) => sanitizeOtbGame(JSON.parse(JSON.stringify(toSavedOtb(g, now))));

  it('round trips a timed game as paused', () => {
    const g = play(fresh(INC), ['e2e4', 'e7e5'], 1000);
    const saved = toSavedOtb(g, T0 + 5000);
    const back = roundTrip(g, T0 + 5000);
    expect(back).toMatchObject({ id: 'g1', status: 'paused', turnStartedAt: null, flip: true, clock: INC, variant: 'standard' });
    expect(back?.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
    expect(back?.clockState).toEqual(saved.clockState);
    expect(back?.moves.map((m) => m.clock)).toEqual(g.moves.map((m) => m.clock));
  });

  it('round trips an untimed game as playing', () => {
    const back = roundTrip(play(fresh(null, false), ['d2d4']));
    expect(back).toMatchObject({ status: 'playing', clock: null, flip: false });
    expect(back?.moves).toHaveLength(1);
  });

  it('keeps the variant, the start position, the names and every kind of clock', () => {
    for (const spec of [...Object.values(DEFAULT_SPECS), { kind: 'delay', base: 60_000, delay: 2000 } as ClockSpec]) {
      const g0 = startOtb({ id: 'k', now: T0, variant: 'crazyhouse', clock: spec, flip: false, names: { w: 'Ada', b: 'Bo' } });
      const g = play(g0, ['e2e4', 'd7d5', 'e4d5', 'd8d5'], 2000);
      const back = roundTrip(g);
      expect(back).toMatchObject({ variant: 'crazyhouse', startFen: g0.startFen, clock: spec, names: { w: 'Ada', b: 'Bo' }, flip: false });
      expect(back?.moves.map((m) => m.clock)).toEqual(g.moves.map((m) => m.clock));
      // The pocket is rebuilt from the moves, and the game goes on after a take back.
      expect(otbPosition(back as OtbGame).pockets?.w.p).toBe(1);
      const resumed = resumeOtb(back as OtbGame, T0 + 200_000);
      expect(takeBackOtb(resumed, T0 + 201_000).clockState).toEqual(g.moves[2].clock);
    }
  });

  it('keeps a Chess960 start', () => {
    const g = play(fresh(null, true, 'chess960'), ['e2e4']);
    expect(roundTrip(g)).toMatchObject({ variant: 'chess960', startFen: g.startFen });
  });

  it('rejects junk, over games and illegal moves', () => {
    const g = play(fresh(INC), ['e2e4'], 1000);
    const plain = JSON.parse(JSON.stringify(g)) as Record<string, unknown>;
    expect(sanitizeOtbGame(null)).toBeNull();
    expect(sanitizeOtbGame('x')).toBeNull();
    expect(sanitizeOtbGame({})).toBeNull();
    expect(sanitizeOtbGame({ ...plain, id: '' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, flip: 'yes' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, status: 'over' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, result: { winner: 'w', reason: 'resign' } })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, variant: 'bughouse' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, startFen: 'nonsense' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, clock: { kind: 'sudden', base: -1 } })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, clockState: { w: NaN, b: 1 } })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: [{ uci: 'e2e5', san: 'x', clock: g.clockState }] })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: [{ uci: 'e2e4', san: 'e4' }] })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: 'no' })).toBeNull();
    const mated = FOOLS.map((u) => ({ uci: u, san: 'x', clock: g.clockState }));
    expect(sanitizeOtbGame({ ...plain, moves: mated })).toBeNull();
  });

  it('cleans names that were saved too long', () => {
    const plain = JSON.parse(JSON.stringify(fresh())) as Record<string, unknown>;
    expect(sanitizeOtbGame({ ...plain, names: { w: 'y'.repeat(50), b: 3 } })?.names).toEqual({ w: 'y'.repeat(20), b: 'Black' });
  });
});

describe('a game saved before variants and the other clocks', () => {
  // The shape written by the first version of this screen: { base, inc } clock, clocks { w, b }, clk on each move.
  const OLD = {
    id: 'old1',
    startedAt: T0,
    clock: { base: 60_000, inc: 2000 },
    flip: true,
    moves: [
      { uci: 'e2e4', san: 'e4', clk: 60_000 },
      { uci: 'e7e5', san: 'e5', clk: 57_000 },
    ],
    clocks: { w: 60_000, b: 57_000 },
    turnStartedAt: null,
    status: 'paused',
    result: null,
    reason: null,
  };

  it('loads as standard chess with an increment clock and carries on', () => {
    const g = sanitizeOtbGame(JSON.parse(JSON.stringify(OLD)));
    expect(g).not.toBeNull();
    if (!g) return;
    expect(g).toMatchObject({
      id: 'old1',
      variant: 'standard',
      clock: { kind: 'increment', base: 60_000, inc: 2000 },
      names: { w: 'White', b: 'Black' },
      status: 'paused',
      turnStartedAt: null,
    });
    expect(g.startFen).toBe(fresh().startFen);
    expect(g.clockState).toMatchObject({ w: 60_000, b: 57_000 });
    // Each move's clock is rebuilt from the mover's time and the other side's last known time.
    expect(g.moves[0]).toMatchObject({ uci: 'e2e4', san: 'e4', clock: { w: 60_000, b: 60_000 } });
    expect(g.moves[1]).toMatchObject({ uci: 'e7e5', clock: { w: 60_000, b: 57_000 } });
    const resumed = resumeOtb(g, T0 + 500_000);
    const r = applyOtbMove(resumed, 'g1f3', T0 + 504_000);
    expect(r.kind).toBe('moved');
    // 60 s - 4 s + 2 s increment.
    expect(r.state.clockState.w).toBe(58_000);
    // Taking back goes to the state rebuilt for the move before.
    expect(takeBackOtb(resumeOtb(g, T0 + 500_000), T0 + 501_000).clockState).toEqual(g.moves[0].clock);
  });

  it('an old clock without increment is sudden death, and an old game without a clock is untimed', () => {
    const sudden = sanitizeOtbGame({ ...OLD, clock: { base: 300_000, inc: 0 }, clocks: { w: 300_000, b: 290_000 } });
    expect(sudden?.clock).toEqual({ kind: 'sudden', base: 300_000 });
    const untimed = sanitizeOtbGame({
      id: 'old2', startedAt: T0, clock: null, flip: false, moves: [{ uci: 'd2d4', san: 'd4' }], clocks: { w: 0, b: 0 },
      turnStartedAt: null, status: 'playing', result: null, reason: null,
    });
    expect(untimed).toMatchObject({ variant: 'standard', clock: null, status: 'playing', flip: false });
    expect(untimed?.moves).toHaveLength(1);
  });

  it('refuses an old game that is damaged', () => {
    expect(sanitizeOtbGame({ ...OLD, clocks: { w: NaN, b: 1 } })).toBeNull();
    expect(sanitizeOtbGame({ ...OLD, clock: { base: -1, inc: 0 } })).toBeNull();
    expect(sanitizeOtbGame({ ...OLD, moves: [{ uci: 'e2e4', san: 'e4' }] })).toBeNull();
    expect(sanitizeOtbGame({ ...OLD, moves: [{ uci: 'e2e5', san: 'x', clk: 1 }] })).toBeNull();
  });
});

describe('pgn', () => {
  it('parses and has the same moves, timed, with the names and the time control', () => {
    const g0 = startOtb({ id: 'p', now: T0, variant: 'standard', clock: INC, flip: true, names: { w: 'Ada', b: 'Bo' } });
    const g = play(g0, FOOLS, 1500);
    const pgn = otbPgn(g, new Date(T0));
    const parsed = parsePgnGame(pgn);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.game.ucis).toEqual(FOOLS);
    expect(parsed.game.result).toBe('0-1');
    expect(parsed.game.headers.TimeControl).toBe('60+2');
    expect(parsed.game.headers.White).toBe('Ada');
    expect(parsed.game.headers.Black).toBe('Bo');
    expect(parsed.game.clocksMs.every((c) => c !== null)).toBe(true);
  });

  it('writes the mover\'s time after each move', () => {
    const g = play(fresh({ kind: 'sudden', base: 60_000 }), ['e2e4', 'e7e5'], 5000);
    const parsed = parsePgnGame(otbPgn(g, new Date(T0)));
    expect(parsed.ok && parsed.game.headers.TimeControl).toBe('60+0');
    expect(parsed.ok && parsed.game.clocksMs).toEqual([60_000, 55_000]);
  });

  it('has no clock comments and no time control for the other kinds or no clock', () => {
    const untimed = otbPgn(play(fresh(), FOOLS), new Date(T0));
    expect(untimed).not.toContain('%clk');
    expect(untimed).not.toContain('TimeControl');
    expect(parsePgnGame(untimed).ok).toBe(true);
    const delayed = otbPgn(play(fresh({ kind: 'delay', base: 60_000, delay: 2000 }), ['e2e4', 'e7e5']), new Date(T0));
    expect(delayed).not.toContain('TimeControl');
    expect(delayed).toContain('%clk');
  });

  it('names the variant and the start position of a variant game', () => {
    const g = play(fresh(null, true, 'atomic'), ['e2e4']);
    expect(otbPgn(g, new Date(T0))).toContain('[Variant "Atomic"]');
    const c = fresh(null, true, 'chess960', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(otbPgn(c, new Date(T0))).toContain('[FEN "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"]');
  });
});

describe('pieces facing the players', () => {
  const after = (g: OtbGame, ucis: string[]) => ucis.reduce((cur, u, i) => {
    const r = applyOtbMove(cur, u, T0 + 1000 * (i + 1));
    if (r.kind !== 'moved') throw new Error(`${u} was not played`);
    return r.state;
  }, g);

  it('a turning board draws every piece upright', () => {
    expect(upsideDownFor(fresh(null, true), 'w')).toBeUndefined();
  });

  it('a board staying put turns the top player\'s pieces, whoever is to move', () => {
    const g = fresh(null, false);
    expect(upsideDownFor(g, 'w')).toBe('b');
    expect(upsideDownFor(after(g, ['e2e4']), 'w')).toBe('b');
    expect(upsideDownFor(g, 'b')).toBe('w');
  });

  it('turning pieces face whoever is to move, on a board that stays put', () => {
    const g = startOtb({ id: 'p', now: T0, variant: 'standard', clock: null, flip: false, turnPieces: true });
    expect(g.turnPieces).toBe(true);
    expect(upsideDownFor(g, 'w')).toBeUndefined();
    expect(upsideDownFor(after(g, ['e2e4']), 'w')).toBe('all');
    expect(upsideDownFor(after(g, ['e2e4', 'e7e5']), 'w')).toBeUndefined();
    // Flipped by hand, Black sits at the bottom: the pieces face Black on Black's move.
    expect(upsideDownFor(g, 'b')).toBe('all');
    expect(upsideDownFor(after(g, ['e2e4']), 'b')).toBeUndefined();
  });

  it('only applies when the board stays put, and survives saving', () => {
    expect(startOtb({ id: 'p', now: T0, variant: 'standard', clock: null, flip: true, turnPieces: true }).turnPieces).toBeUndefined();
    const g = after(startOtb({ id: 'p', now: T0, variant: 'standard', clock: null, flip: false, turnPieces: true }), ['e2e4']);
    expect(sanitizeOtbGame(JSON.parse(JSON.stringify(toSavedOtb(g, T0 + 5000))))?.turnPieces).toBe(true);
    // Games saved before this mode existed load with the board simply staying put.
    const { turnPieces: _drop, ...older } = toSavedOtb(g, T0 + 5000);
    expect(sanitizeOtbGame(JSON.parse(JSON.stringify(older)))?.turnPieces).toBeUndefined();
    expect(sanitizeOtbGame(JSON.parse(JSON.stringify({ ...older, turnPieces: 'yes' })))?.turnPieces).toBeUndefined();
  });
});
