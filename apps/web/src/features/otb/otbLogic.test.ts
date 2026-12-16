import { describe, expect, it } from 'vitest';
import { parsePgnGame } from '@knightfall/core';
import {
  applyOtbMove, clockNow, clockSpeed, customClock, drawOtb, flaggedOtb, orientationFor, OTB_CLOCKS, otbPgn, otbResultText, pauseOtb, resignOtb, resumeOtb,
  sanitizeOtbGame, startOtb, takeBackOtb, timeOutOtb, toSavedOtb, turnOf, type OtbGame,
} from './otbLogic.ts';

const T0 = 1_700_000_000_000;
const TIMED = { base: 60_000, inc: 2000 };

function fresh(clock: { base: number; inc: number } | null = null, flip = true): OtbGame {
  return startOtb({ id: 'g1', now: T0, clock, flip });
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

describe('options', () => {
  it('lists no clock first, then bullet to classical', () => {
    expect(OTB_CLOCKS[0]).toMatchObject({ id: 'none', clock: null });
    expect(OTB_CLOCKS.map((c) => c.id)).toEqual(['none', '1+0', '2+1', '3+2', '5+0', '10+0', '15+10', '30+0']);
    expect(OTB_CLOCKS.find((c) => c.id === '2+1')?.clock).toEqual({ base: 120_000, inc: 1000 });
  });
});

describe('a game without a clock', () => {
  it('never flags and never runs a clock', () => {
    const g = play(fresh(), ['e2e4', 'e7e5']);
    expect(g.turnStartedAt).toBeNull();
    expect(flaggedOtb(g, T0 + 10 ** 9)).toBeNull();
    expect(clockNow(g, 'w', T0 + 10 ** 9)).toBe(0);
    expect(g.moves[0].clk).toBeUndefined();
  });
});

describe('a timed game', () => {
  it('does not start White\'s clock before the first move and keeps the base after it', () => {
    const g = fresh(TIMED);
    expect(clockNow(g, 'w', T0 + 50_000)).toBe(60_000);
    expect(flaggedOtb(g, T0 + 10 ** 9)).toBeNull();
    const g1 = play(g, ['e2e4'], 30_000);
    expect(g1.clocks.w).toBe(60_000);
    expect(g1.moves[0].clk).toBe(60_000);
    expect(g1.turnStartedAt).toBe(T0 + 30_000);
    expect(clockNow(g1, 'b', T0 + 35_000)).toBe(55_000);
    expect(clockNow(g1, 'w', T0 + 35_000)).toBe(60_000);
  });

  it('adds the increment after later moves', () => {
    const g = play(fresh(TIMED), ['e2e4', 'e7e5', 'g1f3'], 5000);
    // Black spent 5s and got 2s back, White spent 5s on move two and got 2s back.
    expect(g.moves[1].clk).toBe(57_000);
    expect(g.moves[2].clk).toBe(57_000);
  });

  it('flags a side that ran out and plays a time win', () => {
    const g = play(fresh(TIMED), ['e2e4'], 1000);
    expect(flaggedOtb(g, T0 + 1000 + 60_000)).toBe('b');
    const r = applyOtbMove(g, 'e7e5', T0 + 1000 + 61_000);
    expect(r.kind).toBe('flagged');
    expect(r.state).toMatchObject({ status: 'over', result: '1-0', reason: 'time' });
    expect(otbResultText(r.state)).toBe('White won on time');
  });

  it('pauses and resumes the running clock', () => {
    const g = play(fresh(TIMED), ['e2e4'], 1000);
    const p = pauseOtb(g, T0 + 11_000);
    expect(p.status).toBe('paused');
    expect(p.clocks.b).toBe(50_000);
    expect(applyOtbMove(p, 'e7e5', T0 + 12_000).kind).toBe('illegal');
    const r = resumeOtb(p, T0 + 100_000);
    expect(r.status).toBe('playing');
    expect(clockNow(r, 'b', T0 + 105_000)).toBe(45_000);
  });

  it('resumes a game with no moves without starting a clock', () => {
    const p = pauseOtb(fresh(TIMED), T0 + 5000);
    expect(resumeOtb(p, T0 + 9000).turnStartedAt).toBeNull();
  });

  it('does not pause a game without a clock', () => {
    const g = fresh();
    expect(pauseOtb(g, T0)).toBe(g);
  });
});

describe('endings', () => {
  it('fool\'s mate is a win for Black by checkmate', () => {
    const g = play(fresh(), FOOLS);
    expect(g).toMatchObject({ status: 'over', result: '0-1', reason: 'checkmate' });
    expect(otbResultText(g)).toBe('Black won by checkmate');
  });

  it('rejects illegal moves and moves after the end', () => {
    const g = fresh();
    expect(applyOtbMove(g, 'e2e5', T0).kind).toBe('illegal');
    const over = play(g, FOOLS);
    expect(applyOtbMove(over, 'a2a3', T0 + 10 ** 6).kind).toBe('illegal');
  });

  it('resign and draw by agreement', () => {
    const g = play(fresh(TIMED), ['e2e4', 'e7e5'], 1000);
    const w = resignOtb(g, 'w', T0 + 5000);
    expect(w).toMatchObject({ status: 'over', result: '0-1', reason: 'resign' });
    expect(otbResultText(w)).toBe('White resigned. Black won');
    expect(otbResultText(resignOtb(g, 'b', T0))).toBe('Black resigned. White won');
    const d = drawOtb(g, T0 + 5000);
    expect(d).toMatchObject({ result: '1/2-1/2', reason: 'agreed' });
    expect(otbResultText(d)).toBe('Draw by agreement');
  });

  it('words for the other draws and for a time draw', () => {
    const base = { result: '1/2-1/2' as const };
    expect(otbResultText({ ...base, reason: 'stalemate' })).toBe('Draw by stalemate');
    expect(otbResultText({ ...base, reason: 'repetition' })).toBe('Draw by threefold repetition');
    expect(otbResultText({ ...base, reason: 'fifty' })).toBe('Draw by the 50-move rule');
    expect(otbResultText({ ...base, reason: 'material' })).toBe('Draw because neither side can mate');
    expect(otbResultText({ ...base, reason: 'timeDraw' })).toBe('Draw. The time ran out, but the other side could not have mated');
    expect(otbResultText({ result: null, reason: null })).toBe('The game is over');
  });

  it('a flag with mating material left is a win on time', () => {
    const g = play(fresh(TIMED), ['e2e4'], 1000);
    expect(timeOutOtb(g, 'b')).toMatchObject({ result: '1-0', reason: 'time', status: 'over' });
    expect(timeOutOtb(g, 'b').clocks.b).toBe(0);
  });
});

describe('take back', () => {
  it('removes the move and restores the clocks (timed)', () => {
    const g = play(fresh(TIMED), ['e2e4', 'e7e5', 'g1f3'], 5000);
    const t = T0 + 15_000 + 3000;
    const back = takeBackOtb(g, t);
    expect(back.moves).toHaveLength(2);
    expect(turnOf(back)).toBe('w');
    // White had 57s after move 3 (e2e4 clk was the base: 60s, then 5s spent and 2s added). Restored to the clock after move 1.
    expect(back.clocks.w).toBe(60_000);
    // Black keeps what it shows now: 57s after its move, minus the 3s that have passed since.
    expect(back.clocks.b).toBe(54_000);
    expect(back.turnStartedAt).toBe(t);
    expect(back.status).toBe('playing');
  });

  it('back to the start of a timed game stops the clock again', () => {
    const g = play(fresh(TIMED), ['e2e4'], 5000);
    const back = takeBackOtb(g, T0 + 9000);
    expect(back.moves).toHaveLength(0);
    expect(back.turnStartedAt).toBeNull();
    expect(back.clocks).toEqual({ w: 60_000, b: 60_000 });
  });

  it('works without a clock and does nothing with no moves or after the end', () => {
    const g = play(fresh(), ['e2e4', 'e7e5']);
    expect(takeBackOtb(g, T0).moves).toHaveLength(1);
    const empty = fresh();
    expect(takeBackOtb(empty, T0)).toBe(empty);
    const over = play(fresh(), FOOLS);
    expect(takeBackOtb(over, T0)).toBe(over);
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
  it('round trips a timed game as paused', () => {
    const g = play(fresh(TIMED), ['e2e4', 'e7e5'], 1000);
    const saved = toSavedOtb(g, T0 + 5000);
    const back = sanitizeOtbGame(JSON.parse(JSON.stringify(saved)));
    expect(back).toMatchObject({ id: 'g1', status: 'paused', turnStartedAt: null, flip: true, clock: TIMED });
    expect(back?.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
    expect(back?.clocks).toEqual(saved.clocks);
  });

  it('round trips an untimed game as playing', () => {
    const back = sanitizeOtbGame(JSON.parse(JSON.stringify(play(fresh(null, false), ['d2d4']))));
    expect(back).toMatchObject({ status: 'playing', clock: null, flip: false });
    expect(back?.moves).toHaveLength(1);
  });

  it('rejects junk, over games and illegal moves', () => {
    const g = play(fresh(TIMED), ['e2e4'], 1000);
    const plain = JSON.parse(JSON.stringify(g)) as Record<string, unknown>;
    expect(sanitizeOtbGame(null)).toBeNull();
    expect(sanitizeOtbGame('x')).toBeNull();
    expect(sanitizeOtbGame({})).toBeNull();
    expect(sanitizeOtbGame({ ...plain, id: '' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, flip: 'yes' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, status: 'over' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, result: '1-0' })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, clock: { base: -1, inc: 0 } })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, clocks: { w: NaN, b: 1 } })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: [{ uci: 'e2e5', san: 'x', clk: 1 }] })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: [{ uci: 'e2e4', san: 'e4' }] })).toBeNull();
    expect(sanitizeOtbGame({ ...plain, moves: 'no' })).toBeNull();
    const mated = FOOLS.map((u, i) => ({ uci: u, san: 'x', clk: i }));
    expect(sanitizeOtbGame({ ...plain, moves: mated })).toBeNull();
  });
});

describe('pgn', () => {
  it('parses and has the same moves, timed', () => {
    const g = play(fresh(TIMED), FOOLS, 1500);
    const parsed = parsePgnGame(otbPgn(g, new Date(T0)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.game.ucis).toEqual(FOOLS);
    expect(parsed.game.result).toBe('0-1');
    expect(parsed.game.headers.TimeControl).toBe('60+2');
    expect(parsed.game.headers.Event).toBe('Over the board');
    expect(parsed.game.clocksMs.every((c) => c !== null)).toBe(true);
  });

  it('has no clock comments and a dash for the time control when untimed', () => {
    const g = play(fresh(), FOOLS);
    const pgn = otbPgn(g, new Date(T0));
    expect(pgn).not.toContain('%clk');
    expect(pgn).toContain('[TimeControl "-"]');
    const parsed = parsePgnGame(pgn);
    expect(parsed.ok && parsed.game.ucis).toEqual(FOOLS);
  });
});

describe('a custom clock', () => {
  it('turns minutes and seconds into a clock', () => {
    expect(customClock('4', '3')).toEqual({ clock: { base: 240_000, inc: 3000 } });
    expect(customClock(' 1 ', '0')).toEqual({ clock: { base: 60_000, inc: 0 } });
    expect(customClock('180', '180')).toEqual({ clock: { base: 10_800_000, inc: 180_000 } });
  });

  it('refuses minutes outside 1 to 180 or not whole', () => {
    for (const m of ['0', '181', '', 'abc', '2.5', '-3', '1e2']) {
      expect(customClock(m, '0')).toEqual({ error: 'Minutes must be a whole number from 1 to 180.' });
    }
  });

  it('refuses seconds outside 0 to 180 or not whole', () => {
    for (const i of ['181', '', 'x', '1.5', '-1']) {
      expect(customClock('5', i)).toEqual({ error: 'Seconds added must be a whole number from 0 to 180.' });
    }
  });

  it('makes a clock that a saved game keeps', () => {
    const made = customClock('180', '180');
    if (!('clock' in made)) throw new Error('expected a clock');
    const g = startOtb({ id: 'c', now: 0, clock: made.clock, flip: true });
    expect(sanitizeOtbGame(JSON.parse(JSON.stringify(g)))?.clock).toEqual(made.clock);
  });
});

describe('clock speed', () => {
  it('names each preset by start time plus 40 increments', () => {
    const speed = Object.fromEntries(OTB_CLOCKS.filter((c) => c.clock).map((c) => [c.id, clockSpeed(c.clock!)]));
    expect(speed).toEqual({
      '1+0': 'Bullet', '2+1': 'Bullet', '3+2': 'Blitz', '5+0': 'Blitz', '10+0': 'Rapid', '15+10': 'Rapid', '30+0': 'Classical',
    });
  });
});
