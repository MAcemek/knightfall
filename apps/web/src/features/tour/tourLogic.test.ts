import { describe, expect, it } from 'vitest';
import { isTourState, placeCard, shouldOfferTour, tourSteps, type Rect } from './tourLogic.ts';

const card = { width: 340, height: 180 };

describe('tourSteps', () => {
  it('phone order', () => {
    expect(tourSteps('phone').map((s) => s.id)).toEqual(['welcome', 'home', 'puzzles', 'analysis', 'battle', 'more', 'done']);
  });
  it('desktop order', () => {
    expect(tourSteps('desktop').map((s) => s.id)).toEqual(['welcome', 'home', 'puzzles', 'train', 'play', 'battle', 'daily', 'rush', 'analysis', 'coach', 'settings', 'done']);
  });
  it.each(['phone', 'desktop'] as const)('%s steps are complete', (layout) => {
    const steps = tourSteps(layout);
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    expect(steps[0].id).toBe('welcome');
    expect(steps[steps.length - 1].id).toBe('done');
    for (const s of steps) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeGreaterThan(0);
      expect(s.target).toBe(s.id === 'welcome' || s.id === 'done' ? null : s.id);
      expect(s.title + s.body).not.toContain('\u2014');
    }
  });
});

describe('shouldOfferTour', () => {
  it('offers after the first activity, not on the first visit', () => {
    expect(shouldOfferTour({ tourState: null, activity: 0 })).toBe(false);
    expect(shouldOfferTour({ tourState: null, activity: 1 })).toBe(true);
    expect(shouldOfferTour({ tourState: null, activity: 10 })).toBe(true);
    expect(shouldOfferTour({ tourState: null, activity: 11 })).toBe(false);
  });
  it('never again once finished or skipped', () => {
    expect(shouldOfferTour({ tourState: { status: 'skipped', at: 1 }, activity: 1 })).toBe(false);
    expect(shouldOfferTour({ tourState: { status: 'done', at: 1 }, activity: 1 })).toBe(false);
  });
});

describe('isTourState', () => {
  it('checks the shape', () => {
    expect(isTourState({ status: 'done', at: 5 })).toBe(true);
    expect(isTourState({ status: 'skipped', at: 0 })).toBe(true);
    expect(isTourState({ status: 'later', at: 5 })).toBe(false);
    expect(isTourState({ status: 'done' })).toBe(false);
    expect(isTourState({ status: 'done', at: Number.NaN })).toBe(false);
    expect(isTourState(null)).toBe(false);
    expect(isTourState('done')).toBe(false);
  });
});

describe('placeCard', () => {
  const viewport = { width: 375, height: 700 };
  const tab = (i: number): Rect => ({ left: i * 75, top: 640, width: 75, height: 56 });

  it('puts a phone tab card above, inside the gutters', () => {
    const first = placeCard({ target: tab(0), card, viewport });
    expect(first.side).toBe('above');
    expect(first.top).toBe(640 - 12 - 180);
    expect(first.left).toBe(16);
    const last = placeCard({ target: tab(4), card, viewport });
    expect(last.side).toBe('above');
    expect(last.left).toBe(375 - 16 - 340);
  });

  it('puts a desktop sidebar link to the right, centred on it', () => {
    const r = placeCard({ target: { left: 12, top: 200, width: 200, height: 44 }, card, viewport: { width: 1280, height: 800 } });
    expect(r.side).toBe('right');
    expect(r.left).toBe(12 + 200 + 12);
    expect(r.top).toBe(222 - 90);
  });

  it('puts a header icon below, clamped to the right gutter', () => {
    const r = placeCard({ target: { left: 320, top: 8, width: 44, height: 44 }, card, viewport });
    expect(r.side).toBe('below');
    expect(r.top).toBe(8 + 44 + 12);
    expect(r.left).toBe(375 - 16 - 340);
  });

  it('centres a card with no target', () => {
    const r = placeCard({ target: null, card, viewport });
    expect(r).toEqual({ left: 17.5, top: 260, side: 'center' });
  });

  it('falls back to the gutter on a tiny viewport', () => {
    const r = placeCard({ target: null, card, viewport: { width: 200, height: 100 } });
    expect(r.left).toBe(16);
    expect(r.top).toBe(16);
  });
});

describe('tour wording', () => {
  const body = (layout: 'phone' | 'desktop', id: string) => tourSteps(layout).find((s) => s.id === id)?.body ?? '';
  it('More lists what is in the More sheet', () => {
    for (const name of ['Play', 'Train', 'Daily', 'Rush', 'Custom', 'Coach', 'Stats', 'Settings']) expect(body('phone', 'more')).toContain(name);
    expect(body('phone', 'more')).not.toContain('Game Review');
  });
  it('Review mentions importing a game and Key moments', () => {
    expect(body('phone', 'analysis')).toContain('Key moments');
    expect(body('desktop', 'analysis')).toContain('import');
  });
  it('Train mentions My mistakes', () => expect(body('desktop', 'train')).toContain('My mistakes'));
});
