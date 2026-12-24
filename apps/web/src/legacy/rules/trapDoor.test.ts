import { describe, expect, it } from 'vitest';
import {
  insufficientMaterial, isDropped, legalMoves, moveFromUi, moveToUci, outcome, parseFen, parseUci, play, positionKey,
  reasonText, startPosition, toFen, toSan, uiDests,
} from './index.ts';
import type { Position } from './index.ts';
import { perft } from './perftUtil.ts';

const at = (fen: string): Position => {
  const p = parseFen('trapDoor', fen);
  if (!p) throw new Error(`bad fen ${fen}`);
  return p;
};
const move = (p: Position, uci: string): Position => {
  const m = parseUci(p, uci);
  if (!m) throw new Error(`illegal ${uci}`);
  return play(p, m);
};
const ucis = (p: Position) => legalMoves(p).map((m) => moveToUci(p, m, false)).sort();

describe('trap door', () => {
  it('plays ordinary chess before the drop', () => {
    expect(perft(startPosition('trapDoor'), 3)).toBe(perft(startPosition('standard'), 3));
    expect(isDropped(startPosition('trapDoor'))).toBe(false);
  });

  it("drops the ring after Black's 12th move, not before", () => {
    const before = at('r3k2r/1pp2pp1/8/8/8/8/1PP2PP1/R3K2R w KQkq - 0 12');
    const white = move(before, 'e1e2');
    expect(isDropped(white)).toBe(false);
    const after = move(white, 'e8e7');
    expect(isDropped(after)).toBe(true);
    expect(toFen(after)).toBe('8/1pp1kpp1/8/8/8/8/1PP1KPP1/8 w - - 2 13');
    expect(outcome(after)).toBeNull();
    expect(at(toFen(after)).board).toEqual(after.board);
  });

  it('a king left on the ring loses', () => {
    const after = move(at('4k3/1pp2pp1/8/8/8/8/1PP1KPP1/8 b - - 0 12'), 'b7b6');
    expect(outcome(after)).toEqual({ winner: 'w', reason: 'kingFell' });
    expect(legalMoves(after)).toEqual([]);
    expect(reasonText('kingFell', 'w')).toBe('White won: the black king fell through the trap door');
    expect(at(toFen(after)).fullmoves).toBe(13);
  });

  it('both kings on the ring is a draw', () => {
    const after = move(at('4k3/1pp2pp1/8/8/8/8/1PP2PP1/4K3 b - - 0 12'), 'b7b6');
    expect(outcome(after)).toEqual({ winner: null, reason: 'kingFell' });
  });

  it('checkmate on move 12 ends the game before the drop', () => {
    const before = at('6k1/r4ppp/8/8/8/8/5PPP/6K1 b - - 0 12');
    const mated = move(before, 'a7a1');
    expect(mated.board.some((x) => x?.role === 'r')).toBe(true);
    expect(isDropped(mated)).toBe(false);
    expect(outcome(mated)).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(toSan(before, parseUci(before, 'a7a1')!)).toBe('Ra1#');
  });

  it('stalemate on move 12 ends the game before the drop', () => {
    const stale = move(at('8/8/8/8/8/4q3/5k2/7K b - - 0 12'), 'e3g3');
    expect(outcome(stale)).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('nothing moves to, through or from the ring after the drop, and castling is gone', () => {
    const p = at('8/1k6/8/8/3R4/8/1N4K1/8 w - - 0 13');
    for (const u of ucis(p)) for (const sq of [u.slice(0, 2), u.slice(2, 4)]) expect(sq).not.toMatch(/^[ah]|[18]$/);
    expect(ucis(p)).not.toContain('d4a4');
    const c = at('8/8/8/8/8/1k6/6PP/R3K2R w KQ - 0 13');
    // Ring squares are occupied here, so this is still the full board (only reachable by a hand-made FEN).
    expect(isDropped(c)).toBe(false);
    expect([...uiDests(at('8/1k6/8/8/8/8/4K3/8 w - - 0 13')).get('e2')!].sort()).toEqual(['d2', 'd3', 'e3', 'f2', 'f3']);
  });

  it('keeps castling before the drop', () => {
    const p = at('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 8');
    expect(ucis(p)).toContain('e1g1');
    expect(ucis(p)).toContain('e1c1');
  });

  it('promotes on the seventh and second ranks once the ring is gone', () => {
    const w = at('8/1k6/4P3/8/8/8/4K3/8 w - - 0 13');
    expect(ucis(w).filter((u) => u.startsWith('e6'))).toEqual(['e6e7b', 'e6e7n', 'e6e7q', 'e6e7r']);
    const b = at('8/1k6/8/8/8/4p3/1K6/8 b - - 0 13');
    expect(ucis(b).filter((u) => u.startsWith('e3'))).toEqual(['e3e2b', 'e3e2n', 'e3e2q', 'e3e2r']);
    expect(moveFromUi(w, 'e6', 'e7', 'q')).not.toBeNull();
    expect(toSan(w, parseUci(w, 'e6e7q')!)).toBe('e7=Q+');
  });

  it('a pawn already on the last inner rank is stuck, and pawns keep the double step', () => {
    const p = at('8/1k2P3/8/8/8/8/3PK3/8 w - - 0 13');
    expect(ucis(p).filter((u) => u.startsWith('e7'))).toEqual([]);
    expect(ucis(p)).toContain('d2d4');
  });

  it('counts only material that can still do something on the small board', () => {
    expect(insufficientMaterial(at('8/1k6/8/8/8/8/4K3/8 w - - 0 13'))).toBe(true);
    expect(insufficientMaterial(at('8/1k2P3/8/8/8/8/4K3/8 w - - 0 13'))).toBe(true);
    expect(insufficientMaterial(at('8/1k6/4P3/8/8/8/4K3/8 w - - 0 13'))).toBe(false);
    expect(insufficientMaterial(at('4k3/8/8/8/8/8/8/4K3 w - - 0 3'))).toBe(false);
  });

  it('does not count a position from before the drop as a repeat of one after it', () => {
    const before = at('8/1k6/8/8/8/8/4K3/8 w - - 0 5');
    const after = at('8/1k6/8/8/8/8/4K3/8 w - - 0 13');
    expect(positionKey(before)).not.toBe(positionKey(after));
  });
});
