import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  attackingMoves, boardPieces, captureSquare, defendingMoves, isPieceSafe, PIECE_VALUE,
  pieceMaterial, sacrificedMaterial, unsafePieces, withTurn, type BoardPiece,
} from './pieceSafety.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const piece = (square: string, type: string, color: string) => ({ square, type, color }) as BoardPiece;

describe('withTurn / pieceMaterial / board helpers', () => {
  it('flips the side to move and clears en passant only when the turn changes', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    expect(withTurn(fen, 'b')).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
    expect(withTurn(fen, 'w')).toBe(fen);
  });
  it('counts non-pawn, non-king material of both sides', () => {
    expect(pieceMaterial(START)).toBe(62);
    expect(pieceMaterial('4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1')).toBe(0);
    expect(pieceMaterial('r3k3/8/8/8/8/8/8/3QK1N1 w - - 0 1')).toBe(5 + 9 + 3);
  });
  it('lists the pieces and finds the capture square (en passant included)', () => {
    expect(boardPieces(new Chess())).toHaveLength(32);
    expect(PIECE_VALUE).toMatchObject({ p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity });
    const c = new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const ep = c.moves({ verbose: true }).find((m) => m.to === 'd6')!;
    expect(captureSquare(ep)).toBe('d5');
    const plain = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1').moves({ verbose: true }).find((m) => m.captured)!;
    expect(captureSquare(plain)).toBe('d5');
  });
});

describe('attackingMoves', () => {
  const doubled = '4k3/8/8/p7/8/8/R7/R3K3 w - - 0 1';
  const pawn = piece('a5', 'p', 'b');
  it('finds the direct attacker only without transitive', () => {
    expect(attackingMoves(doubled, pawn, false)).toEqual([{ piece: 'r', color: 'w', from: 'a2', to: 'a5', promotion: undefined }]);
  });
  it('sees the rook behind it (a battery) with transitive', () => {
    const all = attackingMoves(doubled, pawn);
    expect(all.map((m) => m.from).sort()).toEqual(['a1', 'a2']);
  });
  it('counts a king that attacks the piece, and nothing for an unattacked piece', () => {
    const k = attackingMoves('8/8/8/3p4/4K3/8/8/k7 w - - 0 1', piece('d5', 'p', 'b'));
    expect(k.map((m) => m.piece)).toEqual(['k']);
    expect(attackingMoves(START, piece('e2', 'p', 'w'))).toEqual([]);
  });
});

describe('defendingMoves', () => {
  it('returns the recaptures after the capture', () => {
    const d = defendingMoves('4k3/8/1p6/p7/8/8/R7/R3K3 w - - 0 1', piece('a5', 'p', 'b'));
    expect(d.map((m) => `${m.piece}${m.from}`)).toEqual(['pb6']);
  });
  it('is empty for an undefended piece and counts a rook defender', () => {
    expect(defendingMoves('4k3/8/8/p7/8/8/R7/4K3 w - - 0 1', piece('a5', 'p', 'b'))).toEqual([]);
    expect(defendingMoves('r3k3/8/8/p7/8/8/R7/4K3 w - - 0 1', piece('a5', 'p', 'b')).map((m) => m.from)).toEqual(['a8']);
  });
  it("for an unattacked piece counts its own side's pieces covering the square", () => {
    const d = defendingMoves('4k3/8/8/8/8/8/3P4/3RK3 w - - 0 1', piece('d2', 'p', 'w'));
    expect(d.map((m) => m.from).sort()).toEqual(['d1', 'e1']);
  });
});

describe('isPieceSafe rules', () => {
  it('rule 1: a rook that just took a knight, attacked once by a minor and defended, is safe', () => {
    const fen = '4k3/8/4b3/3R4/4P3/8/8/4K3 w - - 0 1';
    const rook = piece('d5', 'r', 'w');
    expect(isPieceSafe(fen, rook, { captured: 'n' })).toBe(true);
    // Not a knight capture, or no capture at all: the bishop is a cheaper attacker (rule 2).
    expect(isPieceSafe(fen, rook, { captured: 'p' })).toBe(false);
    expect(isPieceSafe(fen, rook)).toBe(false);
  });
  it('rule 2: any cheaper direct attacker makes it unsafe, however well defended', () => {
    expect(isPieceSafe('4k3/8/8/3p4/4N3/4P3/8/3RK3 b - - 0 1', piece('e4', 'n', 'w'))).toBe(false);
  });
  it('rule 3: attackers <= defenders is safe (also when nothing attacks it)', () => {
    expect(isPieceSafe('3rk3/8/8/3r4/8/8/3R4/4K3 w - - 0 1', piece('d5', 'r', 'b'))).toBe(true);
    expect(isPieceSafe(START, piece('b1', 'n', 'w'))).toBe(true);
  });
  it('rule 4: cheaper than the cheapest direct attacker and defended by something cheaper than it', () => {
    // Knight d5 hit by a rook battery (2 attackers), defended once by a pawn.
    const fen = '4k3/8/4p3/3n4/8/8/3R4/3RK3 w - - 0 1';
    expect(attackingMoves(fen, piece('d5', 'n', 'b'))).toHaveLength(2);
    expect(defendingMoves(fen, piece('d5', 'n', 'b'))).toHaveLength(1);
    expect(isPieceSafe(fen, piece('d5', 'n', 'b'))).toBe(true);
    // A queen defender is not cheaper than the rook attacker.
    expect(isPieceSafe('3qk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', piece('d5', 'n', 'b'))).toBe(false);
  });
  it('rule 5: any pawn defender is safe', () => {
    // Bishop d5 attacked by two knights (equal value), defended by a pawn.
    expect(isPieceSafe('4k3/8/4p3/3b4/5N2/2N5/8/4K3 w - - 0 1', piece('d5', 'b', 'b'))).toBe(true);
  });
  it('rule 6: otherwise unsafe', () => {
    // Same, but the defender is a rook: 2 attackers > 1 defender, no pawn, not cheaper than a knight.
    expect(isPieceSafe('3rk3/8/8/3b4/5N2/2N5/8/4K3 w - - 0 1', piece('d5', 'b', 'b'))).toBe(false);
    expect(isPieceSafe('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', piece('d5', 'n', 'b'))).toBe(false);
  });
});

describe('unsafePieces', () => {
  it('lists unsafe non-pawn pieces worth more than what was just captured', () => {
    const fen = '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1';
    expect(unsafePieces(fen, 'w')).toEqual([piece('e4', 'n', 'w')]);
    expect(unsafePieces(fen, 'w', { captured: 'n' })).toEqual([]);
    expect(unsafePieces(fen, 'b')).toEqual([]);
  });
});

describe('sacrificedMaterial: what the move offers with the piece it moved', () => {
  const after = (fen: string, uci: string) => {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return sacrificedMaterial(c.fen(), m);
  };
  it('a knight taken by a pawn for nothing offers 3, for a pawn 2', () => {
    expect(after('4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1', 'c3d5')).toBe(3);
    expect(after('4k3/8/4p3/3p4/8/2N5/8/4K3 w - - 0 1', 'c3d5')).toBe(2);
  });
  it('recaptures count: a defended knight taken by a knight offers nothing', () => {
    expect(after('4k3/8/5n2/8/4P3/2N5/8/4K3 w - - 0 1', 'c3d5')).toBe(0);
    // Taken by a pawn, a pawn comes back: 3 - 1.
    expect(after('4k3/8/4p3/8/4P3/2N5/8/4K3 w - - 0 1', 'c3d5')).toBe(2);
  });
  it('a queen for two rooks is a trade, not a sacrifice', () => {
    expect(after('1r4k1/5p2/3p2nB/p2P4/2p1P3/2P5/PrQ5/2K3R1 w - - 3 36', 'c2b2')).toBeLessThan(2);
  });
  it('a pinned piece cannot take, and pawns and kings never count', () => {
    // The e7 bishop is pinned to its king by the e1 rook: it cannot take on d6.
    expect(after('4k3/4b3/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4d6')).toBe(0);
    expect(after('4k3/8/4p3/8/3P4/8/8/4K3 w - - 0 1', 'd4d5')).toBe(0);
  });
  it('is 0 for a broken position', () => {
    expect(sacrificedMaterial('nonsense', { to: 'd5', piece: 'n' })).toBe(0);
  });
});
