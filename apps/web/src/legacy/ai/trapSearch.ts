/**
 * Knightfall's own Trap Door engine. Stockfish does not know the ring falls, so this takes over before it does: an
 * iterative-deepening alpha-beta search with quiescence and a transposition table over a compact board. The drop is
 * part of making a move, so the search sees it exactly; before it is in reach, the evaluation marks down whatever
 * still stands on the ring. Pure: no worker, no timers beyond the deadline it is given.
 */
import { KING, KNIGHT, RAYS } from '../rules/board.ts';
import { isDropped, legalMoves, moveToUci, parseFen, parseUci, play, startPosition } from '../rules/index.ts';
import type { Position, Role } from '../rules/index.ts';
import { TRAP_DOOR_MOVE, isRing, squareName } from '../rules/types.ts';

/* ---------- pieces and tables ---------- */

const PAWN = 1;
const KNIGHT_P = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING_P = 6;
/** Added to the type for a black piece. */
const BLACK = 8;
const ROLE_CODE: Record<Role, number> = { p: PAWN, n: KNIGHT_P, b: BISHOP, r: ROOK, q: QUEEN, k: KING_P };
const PROMO_CHAR = ['', '', 'n', 'b', 'r', 'q'];

/** A move is from | to << 6 | promotion << 12 | flag << 16. */
const EP = 1;
const CASTLE_SHORT = 2;
const CASTLE_LONG = 3;
const DOUBLE = 4;
const mv = (from: number, to: number, promo = 0, flag = 0): number => from | (to << 6) | (promo << 12) | (flag << 16);
const fromOf = (m: number): number => m & 63;
const toOf = (m: number): number => (m >> 6) & 63;
const promoOf = (m: number): number => (m >> 12) & 15;
const flagOf = (m: number): number => m >> 16;

const INNER = Array.from({ length: 64 }, (_, sq) => !isRing(sq));
const inner = (list: number[]) => list.filter((s) => INNER[s]);
/** The ray up to the first ring square. */
const cut = (ray: number[]) => {
  const n = ray.findIndex((s) => !INNER[s]);
  return n < 0 ? ray : ray.slice(0, n);
};
/** Index 0: the full board. Index 1: after the drop. */
const KNIGHTS = [KNIGHT, KNIGHT.map(inner)];
const KINGS = [KING, KING.map(inner)];
const SLIDES = [RAYS, RAYS.map((rays) => rays.map(cut))];

/* ---------- hashing ---------- */

let seed = 0x2545f491;
const rand32 = (): number => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
};
const table = (n: number) => Int32Array.from({ length: n }, rand32);
const Z_PIECE_LO = table(16 * 64);
const Z_PIECE_HI = table(16 * 64);
const Z_TURN_LO = rand32();
const Z_TURN_HI = rand32();
const Z_CASTLE_LO = table(16);
const Z_CASTLE_HI = table(16);
const Z_EP_LO = table(64);
const Z_EP_HI = table(64);
const Z_DROP_LO = rand32();
const Z_DROP_HI = rand32();
/** Mixed into the table key only: the same placement is worth something else with the drop nearer. */
const Z_COUNT = table(TRAP_DOOR_MOVE + 2);

/* ---------- the board ---------- */

interface Undo {
  move: number;
  captured: number;
  capSq: number;
  ep: number;
  castle: number;
  half: number;
  lo: number;
  hi: number;
  wk: number;
  bk: number;
  full: number;
  dropped: boolean;
  /** What the drop removed, as square | piece << 6. */
  fell: number[] | null;
}

export class TrapBoard {
  readonly sq = new Int8Array(64);
  turn = 0;
  full = 1;
  half = 0;
  ep = -1;
  castle = 0;
  dropped = false;
  /** King squares, white then black; -1 once a king has fallen. */
  readonly king = [-1, -1];
  lo = 0;
  hi = 0;
  private readonly stack: Undo[] = [];

  static from(pos: Position): TrapBoard {
    const b = new TrapBoard();
    pos.board.forEach((p, s) => {
      if (!p) return;
      const code = ROLE_CODE[p.role] + (p.color === 'b' ? BLACK : 0);
      b.put(s, code);
      if (p.role === 'k') b.king[p.color === 'w' ? 0 : 1] = s;
    });
    b.turn = pos.turn === 'w' ? 0 : 1;
    b.full = pos.fullmoves;
    b.half = pos.halfmoves;
    b.ep = pos.epSquare ?? -1;
    if (pos.castling.w.includes(7)) b.castle |= 1;
    if (pos.castling.w.includes(0)) b.castle |= 2;
    if (pos.castling.b.includes(63)) b.castle |= 4;
    if (pos.castling.b.includes(56)) b.castle |= 8;
    b.dropped = isDropped(pos);
    if (b.turn) b.flip(Z_TURN_LO, Z_TURN_HI);
    b.flip(Z_CASTLE_LO[b.castle], Z_CASTLE_HI[b.castle]);
    if (b.ep >= 0) b.flip(Z_EP_LO[b.ep], Z_EP_HI[b.ep]);
    if (b.dropped) b.flip(Z_DROP_LO, Z_DROP_HI);
    return b;
  }

  /** Identifies the position for repetition. */
  get key(): number {
    return (this.hi >>> 0) * 0x200000 + (this.lo >>> 11);
  }

  get countKey(): number {
    return this.dropped ? 0 : Z_COUNT[Math.min(this.full, TRAP_DOOR_MOVE + 1)];
  }

  private flip(lo: number, hi: number): void {
    this.lo ^= lo;
    this.hi ^= hi;
  }

  private put(s: number, code: number): void {
    this.sq[s] = code;
    this.flip(Z_PIECE_LO[code * 64 + s], Z_PIECE_HI[code * 64 + s]);
  }

  private lift(s: number): number {
    const code = this.sq[s];
    if (code) {
      this.sq[s] = 0;
      this.flip(Z_PIECE_LO[code * 64 + s], Z_PIECE_HI[code * 64 + s]);
    }
    return code;
  }

  attacked(s: number, by: number): boolean {
    const b = this.sq;
    const base = by ? BLACK : 0;
    const f = s & 7;
    const pr = (s >> 3) + (by ? 1 : -1);
    if (pr >= 0 && pr < 8) {
      if (f > 0 && b[pr * 8 + f - 1] === base + PAWN) return true;
      if (f < 7 && b[pr * 8 + f + 1] === base + PAWN) return true;
    }
    for (const t of KNIGHT[s]) if (b[t] === base + KNIGHT_P) return true;
    for (const t of KING[s]) if (b[t] === base + KING_P) return true;
    const rays = RAYS[s];
    for (let d = 0; d < 8; d++) {
      const slider = base + (d >= 4 ? BISHOP : ROOK);
      for (const t of rays[d]) {
        const p = b[t];
        if (!p) continue;
        if (p === slider || p === base + QUEEN) return true;
        break;
      }
    }
    return false;
  }

  inCheck(): boolean {
    const k = this.king[this.turn];
    return k >= 0 && this.attacked(k, this.turn ^ 1);
  }

  /** Pseudo-legal moves. `noisy` keeps captures and promotions only. */
  generate(noisy = false): number[] {
    const b = this.sq;
    const us = this.turn;
    const mode = this.dropped ? 1 : 0;
    const out: number[] = [];
    const dir = us ? -8 : 8;
    const last = this.dropped ? (us ? 1 : 6) : us ? 0 : 7;
    const start = us ? 6 : 1;
    const addPawn = (from: number, to: number) => {
      if (to >> 3 === last) for (let r = QUEEN; r >= KNIGHT_P; r--) out.push(mv(from, to, r));
      else out.push(mv(from, to));
    };
    const step = (from: number, to: number) => {
      const t = b[to];
      if (t ? t >> 3 !== us : !noisy) out.push(mv(from, to));
    };
    for (let from = 0; from < 64; from++) {
      const p = b[from];
      if (!p || p >> 3 !== us) continue;
      const type = p & 7;
      if (type === PAWN) {
        const f = from & 7;
        const one = from + dir;
        if (one < 0 || one > 63) continue;
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const to = one + df;
          if (this.dropped && !INNER[to]) continue;
          if (b[to]) {
            if (b[to] >> 3 !== us) addPawn(from, to);
          } else if (to === this.ep) out.push(mv(from, to, 0, EP));
        }
        if (!b[one] && (!this.dropped || INNER[one])) {
          if (!noisy || one >> 3 === last) addPawn(from, one);
          if (!noisy && from >> 3 === start && !b[one + dir]) out.push(mv(from, one + dir, 0, DOUBLE));
        }
      } else if (type === KNIGHT_P) {
        for (const to of KNIGHTS[mode][from]) step(from, to);
      } else if (type === KING_P) {
        for (const to of KINGS[mode][from]) step(from, to);
      } else {
        const end = type === ROOK ? 4 : 8;
        const rays = SLIDES[mode][from];
        for (let d = type === BISHOP ? 4 : 0; d < end; d++) {
          for (const to of rays[d]) {
            step(from, to);
            if (b[to]) break;
          }
        }
      }
    }
    if (!noisy && !this.dropped) this.castles(out);
    return out;
  }

  private castles(out: number[]): void {
    const us = this.turn;
    const rights = us ? this.castle >> 2 : this.castle & 3;
    if (!rights) return;
    const back = us ? 56 : 0;
    const k = back + 4;
    if (this.king[us] !== k || this.attacked(k, us ^ 1)) return;
    const b = this.sq;
    const rook = (us ? BLACK : 0) + ROOK;
    if (rights & 1 && b[back + 7] === rook && !b[back + 5] && !b[back + 6] && !this.attacked(back + 5, us ^ 1)) out.push(mv(k, back + 6, 0, CASTLE_SHORT));
    if (rights & 2 && b[back] === rook && !b[back + 1] && !b[back + 2] && !b[back + 3] && !this.attacked(back + 3, us ^ 1)) out.push(mv(k, back + 2, 0, CASTLE_LONG));
  }

  /**
   * Play a pseudo-legal move. False (and nothing changes) when it leaves the mover's king in check. `drop` false
   * keeps the ring in place, for asking whether the side to move has a move on the full board.
   */
  make(move: number, drop = true): boolean {
    const us = this.turn;
    const from = fromOf(move);
    const to = toOf(move);
    const flag = flagOf(move);
    const u: Undo = {
      move, captured: 0, capSq: to, ep: this.ep, castle: this.castle, half: this.half, lo: this.lo, hi: this.hi,
      wk: this.king[0], bk: this.king[1], full: this.full, dropped: this.dropped, fell: null,
    };
    this.stack.push(u);
    if (this.ep >= 0) this.flip(Z_EP_LO[this.ep], Z_EP_HI[this.ep]);
    this.ep = -1;
    const piece = this.lift(from);
    if (flag === EP) u.capSq = to + (us ? 8 : -8);
    u.captured = this.lift(u.capSq);
    this.put(to, promoOf(move) ? (us ? BLACK : 0) + promoOf(move) : piece);
    if ((piece & 7) === KING_P) this.king[us] = to;
    if (u.captured && (u.captured & 7) === KING_P) this.king[us ^ 1] = -1;
    const back = us ? 56 : 0;
    if (flag === CASTLE_SHORT) this.put(back + 5, this.lift(back + 7));
    else if (flag === CASTLE_LONG) this.put(back + 3, this.lift(back));
    else if (flag === DOUBLE) {
      this.ep = (from + to) >> 1;
      this.flip(Z_EP_LO[this.ep], Z_EP_HI[this.ep]);
    }
    this.half = (piece & 7) === PAWN || u.captured ? 0 : this.half + 1;
    if (this.castle) {
      let c = this.castle;
      if ((piece & 7) === KING_P) c &= us ? 3 : 12;
      for (const s of [from, to]) c &= s === 7 ? ~1 : s === 0 ? ~2 : s === 63 ? ~4 : s === 56 ? ~8 : ~0;
      this.setCastle(c);
    }
    this.turn = us ^ 1;
    this.flip(Z_TURN_LO, Z_TURN_HI);
    if (us) this.full++;
    const k = this.king[us];
    if (k >= 0 && this.attacked(k, us ^ 1)) {
      this.unmake();
      return false;
    }
    if (drop && us && !this.dropped && this.full === TRAP_DOOR_MOVE + 1 && this.hasMove(false)) this.dropRing(u);
    return true;
  }

  private setCastle(c: number): void {
    this.flip(Z_CASTLE_LO[this.castle], Z_CASTLE_HI[this.castle]);
    this.castle = c;
    this.flip(Z_CASTLE_LO[c], Z_CASTLE_HI[c]);
  }

  private dropRing(u: Undo): void {
    u.fell = [];
    for (let s = 0; s < 64; s++) {
      if (INNER[s] || !this.sq[s]) continue;
      const code = this.lift(s);
      u.fell.push(s | (code << 6));
      if ((code & 7) === KING_P) this.king[code >> 3] = -1;
    }
    this.setCastle(0);
    if (this.ep >= 0 && !INNER[this.ep]) {
      this.flip(Z_EP_LO[this.ep], Z_EP_HI[this.ep]);
      this.ep = -1;
    }
    this.dropped = true;
    this.flip(Z_DROP_LO, Z_DROP_HI);
  }

  unmake(): void {
    const u = this.stack.pop() as Undo;
    this.turn ^= 1;
    const us = this.turn;
    const b = this.sq;
    if (u.fell) for (const x of u.fell) b[x & 63] = x >> 6;
    const from = fromOf(u.move);
    const to = toOf(u.move);
    b[from] = promoOf(u.move) ? (us ? BLACK : 0) + PAWN : b[to];
    b[to] = 0;
    if (u.captured) b[u.capSq] = u.captured;
    const back = us ? 56 : 0;
    const flag = flagOf(u.move);
    if (flag === CASTLE_SHORT) {
      b[back + 7] = b[back + 5];
      b[back + 5] = 0;
    } else if (flag === CASTLE_LONG) {
      b[back] = b[back + 3];
      b[back + 3] = 0;
    }
    this.ep = u.ep;
    this.castle = u.castle;
    this.half = u.half;
    this.lo = u.lo;
    this.hi = u.hi;
    this.king[0] = u.wk;
    this.king[1] = u.bk;
    this.full = u.full;
    this.dropped = u.dropped;
  }

  hasMove(drop = true): boolean {
    for (const m of this.generate()) {
      if (!this.make(m, drop)) continue;
      this.unmake();
      return true;
    }
    return false;
  }

  legal(): number[] {
    return this.generate().filter((m) => {
      if (!this.make(m, false)) return false;
      this.unmake();
      return true;
    });
  }

  /** As the legacy rules write it: castling as the king's two-square step. */
  uci(move: number): string {
    return squareName(fromOf(move)) + squareName(toOf(move)) + PROMO_CHAR[promoOf(move)];
  }

  /* ---------- evaluation ---------- */

  /** Kings, and pawns that can never move again. */
  insufficient(): boolean {
    let minors = 0;
    let stuck = 0;
    for (let s = 0; s < 64; s++) {
      const p = this.sq[s];
      const type = p & 7;
      if (!p || type === KING_P) continue;
      if (type === PAWN && s >> 3 === (p >> 3 ? 1 : 6)) stuck++;
      else if (type === KNIGHT_P || type === BISHOP) minors++;
      else return false;
    }
    return stuck ? minors === 0 : minors <= 1;
  }

  /** Centipawns for the side to move. */
  evaluate(): number {
    const b = this.sq;
    const mode = this.dropped ? 1 : 0;
    const values = this.dropped ? VALUES_SMALL : VALUES;
    // Plies still to be played before the ring falls, and how pressing that is (0 to 1).
    const plies = (TRAP_DOOR_MOVE - this.full) * 2 + (this.turn ? 1 : 2);
    const near = this.dropped ? 0 : Math.min(1, Math.max(0, (15 - plies) / 14));
    const fade = 0.08 + 0.84 * near * Math.sqrt(near);
    let score = 0;
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p) continue;
      const side = p >> 3;
      const type = p & 7;
      const rank = side ? 7 - (s >> 3) : s >> 3;
      const centre = CENTRE[s];
      let v = values[type];
      if (type === PAWN) {
        if (this.dropped) v = rank === 6 ? 15 : v + PAWN_PUSH[rank];
        else v += rank * 4 + (centre >= 5 ? 12 : 0);
      } else if (type !== KING_P) {
        v += centre * (type === KNIGHT_P ? 6 : type === BISHOP ? 4 : 2);
        let open = 0;
        if (type === KNIGHT_P) for (const t of KNIGHTS[mode][s]) open += b[t] ? 0 : 1;
        else {
          const end = type === ROOK ? 4 : 8;
          for (let d = type === BISHOP ? 4 : 0; d < end; d++) {
            for (const t of SLIDES[mode][s][d]) {
              if (b[t]) break;
              open++;
            }
          }
        }
        v += open * (type === QUEEN ? 1 : 3);
      } else if (this.dropped) {
        v += centre * 5;
      } else {
        v -= rank * 12;
      }
      if (!this.dropped && !INNER[s]) v = type === KING_P ? v - (40 + 1400 * near * near) : v - values[type] * fade;
      score += side ? -v : v;
    }
    score = Math.round(score);
    return (this.turn ? -score : score) + 8;
  }
}

const VALUES = [0, 100, 310, 325, 500, 900, 0];
/** On 6x6 knights have more room than bishops' long diagonals are worth. */
const VALUES_SMALL = [0, 100, 300, 290, 470, 880, 0];
const PAWN_PUSH = [0, 0, 5, 18, 40, 90, 0, 0];
/** 0 in the corners up to 6 on the four middle squares. */
const CENTRE = Array.from({ length: 64 }, (_, s) => 6 - (Math.abs((s & 7) - 3.5) + Math.abs((s >> 3) - 3.5) - 1));

/* ---------- search ---------- */

const MATE = 100_000;
const MATE_BOUND = MATE - 1000;
const MAX_PLY = 48;
const TT_SIZE = 1 << 18;
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

export interface SearchLimits {
  depth: number;
  timeMs?: number;
  maxNodes?: number;
  /** Random centipawns (plus or minus) added to each root move, for the weaker levels. */
  noise?: number;
  random?: () => number;
  /** `key` of every earlier position of the game, for repetition. */
  history?: readonly number[];
}

export interface SearchResult {
  move: number;
  score: number;
  depth: number;
  nodes: number;
}

const OUT_OF_TIME = Symbol('out of time');

class Search {
  private readonly ttKey = new Int32Array(TT_SIZE);
  private readonly ttScore = new Int32Array(TT_SIZE);
  private readonly ttMove = new Int32Array(TT_SIZE);
  private readonly ttInfo = new Int16Array(TT_SIZE);
  private readonly killers = new Int32Array(MAX_PLY * 2);
  private readonly history = new Int32Array(64 * 64);
  private readonly seen: Set<number>;
  private readonly path: number[] = [];
  private readonly deadline: number;
  private readonly maxNodes: number;
  nodes = 0;
  /** The first iteration always finishes, so there is always a searched answer. */
  canStop = false;

  constructor(private readonly board: TrapBoard, limits: SearchLimits) {
    this.seen = new Set(limits.history);
    this.deadline = limits.timeMs ? performance.now() + limits.timeMs : Infinity;
    this.maxNodes = limits.maxNodes ?? Infinity;
  }

  private tick(): void {
    this.nodes++;
    if (!this.canStop) return;
    if (this.nodes >= this.maxNodes || ((this.nodes & 1023) === 0 && performance.now() > this.deadline)) throw OUT_OF_TIME;
  }

  private order(moves: number[], ttMove: number, ply: number): number[] {
    const b = this.board.sq;
    const score = (m: number): number => {
      if (m === ttMove) return 1e9;
      const victim = b[toOf(m)] & 7;
      if (victim || promoOf(m)) return 1e8 + victim * 100 + promoOf(m) * 100 - (b[fromOf(m)] & 7);
      if (m === this.killers[ply * 2]) return 9e7;
      if (m === this.killers[ply * 2 + 1]) return 8e7;
      return this.history[m & 4095];
    };
    return moves
      .map((m) => ({ m, s: score(m) }))
      .sort((x, y) => y.s - x.s)
      .map((x) => x.m);
  }

  /** The score when a king has fallen, or null. */
  private fallen(ply: number): number | null {
    const [w, k] = this.board.king;
    if (w >= 0 && k >= 0) return null;
    if (w < 0 && k < 0) return 0;
    return this.board.king[this.board.turn] < 0 ? -MATE + ply : MATE - ply;
  }

  private quiesce(alpha: number, beta: number, ply: number, checks: number): number {
    this.tick();
    const board = this.board;
    const over = this.fallen(ply);
    if (over !== null) return over;
    const check = checks > 0 && board.inCheck();
    let best = -MATE + ply;
    if (!check) {
      best = board.evaluate();
      if (best >= beta || ply >= MAX_PLY) return best;
      if (best > alpha) alpha = best;
    }
    let legal = 0;
    for (const m of this.order(board.generate(!check), 0, Math.min(ply, MAX_PLY - 1))) {
      if (!board.make(m)) continue;
      legal++;
      const score = -this.quiesce(-beta, -alpha, ply + 1, check ? checks - 1 : checks);
      board.unmake();
      if (score > best) {
        best = score;
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      }
    }
    return check && !legal ? -MATE + ply : best;
  }

  search(depth: number, alpha: number, beta: number, ply: number): number {
    this.tick();
    const board = this.board;
    const over = this.fallen(ply);
    if (over !== null) return over;
    const key = board.key;
    if (this.seen.has(key) || this.path.includes(key)) return 0;
    if (board.dropped && board.insufficient()) return 0;
    const check = board.inCheck();
    if (check && ply < MAX_PLY / 2) depth++;
    if (depth <= 0 || ply >= MAX_PLY) return this.quiesce(alpha, beta, ply, 2);

    const tag = board.hi ^ board.countKey;
    const slot = (board.lo ^ board.countKey) & (TT_SIZE - 1);
    let ttMove = 0;
    if (this.ttKey[slot] === tag) {
      ttMove = this.ttMove[slot];
      const info = this.ttInfo[slot];
      if (info >> 2 >= depth) {
        let score = this.ttScore[slot];
        if (score > MATE_BOUND) score -= ply;
        else if (score < -MATE_BOUND) score += ply;
        const flag = info & 3;
        if (flag === EXACT || (flag === LOWER && score >= beta) || (flag === UPPER && score <= alpha)) return score;
      }
    }

    const start = alpha;
    let best = -Infinity;
    let bestMove = 0;
    this.path.push(key);
    for (const m of this.order(board.generate(), ttMove, ply)) {
      if (!board.make(m)) continue;
      const score = -this.search(depth - 1, -beta, -alpha, ply + 1);
      board.unmake();
      if (score > best) {
        best = score;
        bestMove = m;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!board.sq[toOf(m)]) {
          this.killers[ply * 2 + 1] = this.killers[ply * 2];
          this.killers[ply * 2] = m;
          this.history[m & 4095] += depth * depth;
        }
        break;
      }
    }
    this.path.pop();
    if (!bestMove) return check ? -MATE + ply : 0;
    this.ttKey[slot] = tag;
    this.ttMove[slot] = bestMove;
    this.ttScore[slot] = best > MATE_BOUND ? best + ply : best < -MATE_BOUND ? best - ply : best;
    this.ttInfo[slot] = (depth << 2) | (best <= start ? UPPER : best >= beta ? LOWER : EXACT);
    return best;
  }

  /** The position now must count as seen for the moves below it. */
  enter(): void {
    this.path.length = 0;
    this.path.push(this.board.key);
  }
}

/**
 * How many replies leave the side that just moved unable to get its king off the ring in time. 0 means it can always
 * escape. `left` is how many moves of its own it has before the drop. With `stopAtFirst`, counting stops at one.
 */
function traps(board: TrapBoard, left: number, stopAtFirst: boolean): number {
  const mover = board.turn ^ 1;
  // The drop has happened, or the game ended on the full board first (mate or stalemate, neither a loss).
  if (board.dropped) return board.king[mover] >= 0 ? 0 : 1;
  if (!board.hasMove()) return 0;
  const k = board.king[mover];
  // A king already inside can be left there; being forced back out by checks is for the search to see.
  if (INNER[k]) return 0;
  if (left === 0) return 1;
  let failed = 0;
  for (const reply of board.generate()) {
    if (!board.make(reply)) continue;
    // The reply itself may have opened the doors.
    const opened = board.dropped as boolean;
    let found: boolean = opened && board.king[mover] >= 0;
    if (!opened) {
      // King moves first: they are what usually gets it out.
      const moves = board.generate().sort((x, y) => Number(fromOf(y) === k) - Number(fromOf(x) === k));
      let any = false;
      for (const m of moves) {
        if (!board.make(m)) continue;
        any = true;
        found = traps(board, left - 1, true) === 0;
        board.unmake();
        if (found) break;
      }
      // Being mated or stalemated by the reply is for the search to judge, not this check.
      if (!any) found = true;
    }
    board.unmake();
    if (!found) {
      failed++;
      if (stopAtFirst) break;
    }
  }
  return failed;
}

/**
 * The legal moves, without those that leave the mover's king to fall when another choice avoids it. When the
 * opponent can trap the king whatever is played, the moves that give them the fewest ways to.
 */
export function safeRootMoves(board: TrapBoard): number[] {
  const moves = board.legal();
  const left = TRAP_DOOR_MOVE + 1 - board.full;
  // Every ring square touches the inner board, so further out than this there is always time.
  if (board.dropped || left > 3 || left < 1) return moves;
  const scored = moves.map((m) => {
    board.make(m);
    const n = traps(board, left - 1, false);
    board.unmake();
    return { m, n };
  });
  const least = Math.min(...scored.map((x) => x.n));
  return scored.filter((x) => x.n === least).map((x) => x.m);
}

/** The best move for the side to move, or null when there is none. */
export function searchMove(board: TrapBoard, limits: SearchLimits): SearchResult | null {
  const search = new Search(board, limits);
  const random = limits.random ?? Math.random;
  const noise = limits.noise ?? 0;
  const root = safeRootMoves(board).map((move) => ({ move, jitter: (random() * 2 - 1) * noise }));
  if (!root.length) return null;
  let result: SearchResult = { move: root[0].move, score: 0, depth: 0, nodes: 0 };
  for (let depth = 1; depth <= limits.depth; depth++) {
    let best = -Infinity;
    let pick = root[0];
    let score = 0;
    try {
      for (const r of root) {
        search.enter();
        board.make(r.move);
        // With noise every move needs its true score; without it, only whether it beats the best so far.
        const alpha = noise || best === -Infinity ? -MATE : best;
        const s = -search.search(depth - 1, -MATE, -alpha, 1);
        board.unmake();
        const noisy = Math.abs(s) > MATE_BOUND ? s : s + r.jitter;
        if (noisy > best) {
          best = noisy;
          pick = r;
          score = s;
        }
      }
    } catch (e) {
      if (e !== OUT_OF_TIME) throw e;
      // The board is mid-search: it is not used again.
      break;
    }
    result = { move: pick.move, score, depth, nodes: search.nodes };
    search.canStop = true;
    root.splice(root.indexOf(pick), 1);
    root.unshift(pick);
    if (Math.abs(score) > MATE_BOUND) break;
  }
  return { ...result, nodes: search.nodes };
}

/* ---------- from a game ---------- */

/** Depth and randomness for levels 1 to 8. The time limit comes from the caller. */
export const TRAP_LEVELS: readonly { depth: number; noise: number }[] = [
  { depth: 1, noise: 220 },
  { depth: 2, noise: 180 },
  { depth: 2, noise: 90 },
  { depth: 3, noise: 70 },
  { depth: 4, noise: 45 },
  { depth: 5, noise: 25 },
  { depth: 7, noise: 8 },
  { depth: 32, noise: 0 },
];

export interface TrapRequest {
  /** "startpos" or a FEN. */
  startFen: string;
  ucis: readonly string[];
  level: number;
  moveTimeMs: number;
  maxNodes?: number;
  random?: () => number;
}

/** The engine's move for a game given as its moves, as UCI. Always legal; throws only when there is none. */
export function trapBestMove(req: TrapRequest): string {
  let pos = req.startFen === 'startpos' ? startPosition('trapDoor') : parseFen('trapDoor', req.startFen);
  if (!pos) throw new Error('bad position');
  const history: number[] = [];
  for (const uci of req.ucis) {
    const move = parseUci(pos, uci);
    if (!move) throw new Error(`illegal move ${uci}`);
    history.push(TrapBoard.from(pos).key);
    pos = play(pos, move);
  }
  const legal = legalMoves(pos);
  if (!legal.length) throw new Error('no move to play');
  const level = TRAP_LEVELS[Math.min(8, Math.max(1, Math.round(req.level))) - 1];
  const board = TrapBoard.from(pos);
  const found = searchMove(board, {
    depth: level.depth, noise: level.noise, timeMs: req.moveTimeMs, maxNodes: req.maxNodes, random: req.random, history,
  });
  const uci = found ? board.uci(found.move) : '';
  return parseUci(pos, uci) ? uci : moveToUci(pos, legal[0], false);
}
