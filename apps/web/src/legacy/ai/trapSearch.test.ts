import { describe, expect, it } from 'vitest';
import { isAbortError } from '../../shared/engine/pool.ts';
import { isRing, legalMoves, moveToUci, outcome, parseFen, parseUci, play, startPosition, toFen } from '../rules/index.ts';
import type { Position } from '../rules/index.ts';
import { TrapEngine } from './trapEngine.ts';
import { TrapBoard, trapBestMove } from './trapSearch.ts';

function seeded(n: number): () => number {
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
const legacy = (p: Position) => legalMoves(p).map((m) => moveToUci(p, m, false)).sort();
const compact = (p: Position) => {
  const b = TrapBoard.from(p);
  return outcome(p)?.reason === 'kingFell' ? [] : b.legal().map((m) => b.uci(m)).sort();
};
const after = (p: Position, uci: string) => play(p, parseUci(p, uci)!);
const best = (fen: string, level = 8, maxNodes = 60_000) =>
  trapBestMove({ startFen: fen, ucis: [], level, moveTimeMs: 20_000, maxNodes, random: seeded(1) });

describe('trap door engine', () => {
  it('agrees with the legacy rules over random games, including the drop', () => {
    const random = seeded(7);
    let drops = 0;
    for (let game = 0; game < 120; game++) {
      let pos = startPosition('trapDoor');
      const board = TrapBoard.from(pos);
      for (let ply = 0; ply < 60; ply++) {
        const list = legacy(pos);
        expect(compact(pos)).toEqual(list);
        if (!list.length) break;
        const uci = list[Math.floor(random() * list.length)];
        const move = board.generate().find((m) => board.uci(m) === uci)!;
        expect(board.make(move)).toBe(true);
        const next = after(pos, uci);
        const fresh = TrapBoard.from(next);
        expect([...board.sq]).toEqual([...fresh.sq]);
        expect([board.key, board.dropped, board.castle]).toEqual([fresh.key, fresh.dropped, fresh.castle]);
        // Undo must restore exactly, across the drop too.
        board.unmake();
        expect([...board.sq]).toEqual([...TrapBoard.from(pos).sq]);
        expect(board.key).toBe(TrapBoard.from(pos).key);
        board.make(move);
        if (board.dropped && !TrapBoard.from(pos).dropped) drops++;
        pos = next;
      }
    }
    expect(drops).toBeGreaterThan(20);
  }, 20_000);

  it('gets its king off the ring in time, at every level', () => {
    const fen = 'r3k2r/1pp2pp1/2n2n2/8/8/2N2N2/1PP2PP1/R3K2R w KQ - 0 12';
    for (let level = 1; level <= 8; level++) {
      const uci = best(fen, level, 4000);
      expect(uci.startsWith('e1')).toBe(true);
      expect(['d2', 'e2', 'f2']).toContain(uci.slice(2, 4));
    }
    // Two moves to go and the king boxed in by its own pieces: the first move has to make room.
    const boxed = '3qk3/1pp2pp1/8/8/8/8/1PPPPPP1/3QKB2 w - - 0 11';
    for (let level = 1; level <= 8; level++) {
      let pos = parseFen('trapDoor', boxed)!;
      pos = after(pos, best(boxed, level, 4000));
      pos = after(pos, 'b7b6');
      const second = trapBestMove({ startFen: toFen(pos), ucis: [], level, moveTimeMs: 5000, maxNodes: 4000, random: seeded(3) });
      pos = after(pos, second);
      const k = pos.board.findIndex((x) => x?.role === 'k' && x.color === 'w');
      expect(isRing(k)).toBe(false);
    }
  });

  it('takes a hanging queen', () => {
    expect(best('4k3/1pp2pp1/8/3q4/8/2N5/1PP1KPP1/8 w - - 0 8')).toBe('c3d5');
  });

  it('finds mate in one and in two', () => {
    const one = '6k1/5ppp/8/8/8/8/1R3PPP/6K1 w - - 0 5';
    expect(outcome(after(parseFen('trapDoor', one)!, best(one)))?.reason).toBe('checkmate');
    // Two rooks ladder on the small board.
    const two = '8/1k6/8/5R2/6R1/8/4K3/8 w - - 0 14';
    let pos = parseFen('trapDoor', two)!;
    pos = after(pos, best(two));
    expect(outcome(pos)).toBeNull();
    for (const reply of legacy(pos)) {
      const p = after(pos, reply);
      const finish = legacy(p).some((u) => outcome(after(p, u))?.reason === 'checkmate');
      expect(finish).toBe(true);
    }
  });

  it('level 8 beats level 1', () => {
    const random = seeded(11);
    const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let points = 0;
    for (const strong of ['w', 'b', 'w'] as const) {
      const ucis: string[] = [];
      let pos = startPosition('trapDoor');
      while (!outcome(pos) && ucis.length < 70) {
        const uci = trapBestMove({ startFen: 'startpos', ucis, level: pos.turn === strong ? 8 : 1, moveTimeMs: 5000, maxNodes: 2500, random });
        ucis.push(uci);
        pos = after(pos, uci);
      }
      const end = outcome(pos);
      const material = pos.board.reduce((n, p) => n + (p ? VALUE[p.role] * (p.color === strong ? 1 : -1) : 0), 0);
      if (end ? end.winner === strong : material >= 3) points++;
    }
    expect(points).toBeGreaterThanOrEqual(2);
  }, 30_000);

  it('can be cancelled, and starts a fresh worker afterwards', async () => {
    let spawned = 0;
    let ended = 0;
    const engine = new TrapEngine(() => {
      spawned++;
      return { onmessage: null, onerror: null, postMessage: () => undefined, terminate: () => void ended++ };
    });
    const req = { startFen: 'startpos', ucis: [], level: 1, moveTimeMs: 1 };
    const first = engine.bestMove(req).catch((e: unknown) => e);
    engine.stop();
    expect(isAbortError(await first)).toBe(true);
    void engine.bestMove(req).catch(() => undefined);
    engine.terminate();
    expect([spawned, ended]).toEqual([2, 2]);
  });
});
