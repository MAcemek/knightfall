import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { HINTS, LESSONS } from './lessons.ts';
import { ENDGAMES, findEndgame, SECTIONS, TOPICS } from './positions.ts';
import fixture from './tablebase.fixture.json';

/**
 * What tablebase.lichess.ovh/standard answered for each position (category for the side to move, which is the
 * trainee), written by scripts/check-endgames.mjs; kept in a fixture so the tests never use the network.
 */
const VERIFIED: Record<string, { fen: string; category: string }> = fixture;

/** The first library's positions: progress is saved by id, so these may never disappear. */
const LEGACY = [
  'kqk', 'krk', 'kbbk', 'kbnk', 'key-squares', 'opposition', 'outside-passer', 'rook-pawn', 'wrong-bishop', 'blockade',
  'lucena', 'philidor', 'vancura', 'rook-v-pawn', 'rook-v-bishop', 'queen-v-pawn-win', 'queen-v-pawn-draw',
  'queen-v-rook', 'queen-v-rook-hard',
];

const pieceCount = (fen: string) => fen.split(' ')[0]!.replace(/[^a-zA-Z]/g, '').length;

describe('curated endgames', () => {
  it('has a verified answer for every position and no extras', () => {
    expect(ENDGAMES.map((p) => p.id).sort()).toEqual(Object.keys(VERIFIED).sort());
    expect(new Set(ENDGAMES.map((p) => p.id)).size).toBe(ENDGAMES.length);
  });

  it('every position is legal, at most 7 pieces, and has the trainee to move', () => {
    for (const p of ENDGAMES) {
      expect(() => new Chess(p.fen), p.id).not.toThrow();
      expect(pieceCount(p.fen), p.id).toBeLessThanOrEqual(7);
      expect(p.fen.split(' ')[1], p.id).toBe(p.side);
      expect(new Chess(p.fen).isGameOver(), p.id).toBe(false);
    }
  });

  it('the tablebase category matches the goal', () => {
    for (const p of ENDGAMES) {
      expect(VERIFIED[p.id]?.fen, p.id).toBe(p.fen);
      expect(VERIFIED[p.id]?.category, p.id).toBe(p.goal);
    }
  });

  it('draws say how long to hold, wins do not', () => {
    for (const p of ENDGAMES) {
      if (p.goal === 'draw') expect(p.holdMoves, p.id).toBeGreaterThan(0);
      else expect(p.holdMoves, p.id).toBeUndefined();
    }
  });

  it('keeps every position of the first library', () => {
    for (const id of LEGACY) expect(findEndgame(id), id).toBeDefined();
  });

  it('has no two identical positions', () => {
    const keys = ENDGAMES.map((p) => p.fen.split(' ').slice(0, 4).join(' '));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('has 6 sections and 29 topics with at least 4 positions each, easy first', () => {
    expect(SECTIONS).toHaveLength(6);
    expect(TOPICS).toHaveLength(29);
    expect(new Set(TOPICS.map((t) => t.section))).toEqual(new Set(SECTIONS.map((s) => s.id)));
    for (const t of TOPICS) {
      const levels = ENDGAMES.filter((p) => p.topic === t.id).map((p) => p.difficulty);
      expect(levels.length, t.id).toBeGreaterThanOrEqual(4);
      expect(levels, t.id).toEqual([...levels].sort((a, b) => a - b));
    }
    const topics = new Set(TOPICS.map((t) => t.id));
    for (const p of ENDGAMES) expect(topics.has(p.topic), p.id).toBe(true);
  });

  it('lists positions topic by topic, in topic order', () => {
    expect([...new Set(ENDGAMES.map((p) => p.topic))]).toEqual(TOPICS.map((t) => t.id));
    expect(ENDGAMES.map((p) => p.topic).filter((t, i, all) => t !== all[i - 1])).toHaveLength(TOPICS.length);
  });

  it('has a lesson per topic and a hint per position, in plain copy', () => {
    expect(Object.keys(LESSONS).sort()).toEqual(TOPICS.map((t) => t.id).sort());
    expect(Object.keys(HINTS).sort()).toEqual(ENDGAMES.map((p) => p.id).sort());
    for (const lesson of Object.values(LESSONS)) {
      expect(lesson.steps.length).toBeGreaterThanOrEqual(2);
      expect(lesson.steps.length).toBeLessThanOrEqual(4);
    }
    const text = JSON.stringify([LESSONS, HINTS, ENDGAMES, SECTIONS, TOPICS]);
    expect(text).not.toContain('\u2014');
  });

  it('finds a position by id', () => {
    expect(findEndgame('lucena')?.title).toBe('Lucena position');
    expect(findEndgame('nope')).toBeUndefined();
    expect(findEndgame(undefined)).toBeUndefined();
  });
});
