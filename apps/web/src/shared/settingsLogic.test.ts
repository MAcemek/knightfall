import { describe, expect, it } from 'vitest';
import { BOARD_THEMES, DAILY_GOALS, boardTheme, DEFAULT_SETTINGS, migrateLegacy, sanitizeSettings } from './settingsLogic.ts';

describe('sanitizeSettings', () => {
  it('returns defaults for junk', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([1, 2])).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid fields and drops invalid ones', () => {
    const s = sanitizeSettings({ sound: false, volume: 0.4, boardTheme: 'dusk', animSpeed: 'off', showCoords: false, autoAdvance: true, premoves: false, autoGamePuzzles: false, selfReview: 'all', vibration: false, dailyGoal: 20, blunderCheck: false, extra: 1 });
    expect(s).toEqual({ sound: false, volume: 0.4, boardTheme: 'dusk', animSpeed: 'off', showCoords: false, autoAdvance: true, premoves: false, autoGamePuzzles: false, selfReview: 'all', vibration: false, dailyGoal: 20, blunderCheck: false });
    expect(sanitizeSettings({ boardTheme: 'green', animSpeed: 'slow', sound: 'yes' })).toEqual(DEFAULT_SETTINGS);
  });
  it('clamps volume to 0..1', () => {
    expect(sanitizeSettings({ volume: 7 }).volume).toBe(1);
    expect(sanitizeSettings({ volume: -2 }).volume).toBe(0);
    expect(sanitizeSettings({ volume: Number.NaN }).volume).toBe(DEFAULT_SETTINGS.volume);
  });
});

describe('premoves setting', () => {
  it('defaults to on', () => {
    expect(DEFAULT_SETTINGS.premoves).toBe(true);
    expect(sanitizeSettings({}).premoves).toBe(true);
  });
  it('old stored settings without the field get the default', () => {
    expect(sanitizeSettings({ sound: false, volume: 0.5 }).premoves).toBe(true);
  });
  it('keeps a boolean and rejects junk', () => {
    expect(sanitizeSettings({ premoves: false }).premoves).toBe(false);
    expect(sanitizeSettings({ premoves: 'no' }).premoves).toBe(true);
    expect(sanitizeSettings({ premoves: 0 }).premoves).toBe(true);
  });
});

describe('selfReview setting', () => {
  it('is off by default, also for settings stored before it existed', () => {
    expect(DEFAULT_SETTINGS.selfReview).toBe('off');
    expect(sanitizeSettings({ sound: false }).selfReview).toBe('off');
  });
  it('keeps valid values and drops anything else', () => {
    expect(sanitizeSettings({ selfReview: 'slow' }).selfReview).toBe('slow');
    expect(sanitizeSettings({ selfReview: true }).selfReview).toBe('off');
  });
});

describe('autoGamePuzzles setting', () => {
  it('defaults to on, also for old stored settings', () => {
    expect(DEFAULT_SETTINGS.autoGamePuzzles).toBe(true);
    expect(sanitizeSettings({ sound: false }).autoGamePuzzles).toBe(true);
  });
  it('keeps a boolean and rejects junk', () => {
    expect(sanitizeSettings({ autoGamePuzzles: false }).autoGamePuzzles).toBe(false);
    expect(sanitizeSettings({ autoGamePuzzles: 'no' }).autoGamePuzzles).toBe(true);
  });
});

describe('vibration and dailyGoal settings', () => {
  it('default to on and 10 for old objects without them', () => {
    const s = sanitizeSettings({ sound: false, volume: 0.5 });
    expect(s.vibration).toBe(true);
    expect(s.dailyGoal).toBe(10);
  });
  it('accept valid values', () => {
    expect(sanitizeSettings({ vibration: false }).vibration).toBe(false);
    for (const g of DAILY_GOALS) expect(sanitizeSettings({ dailyGoal: g }).dailyGoal).toBe(g);
  });
  it('fall back to defaults on bad values', () => {
    expect(sanitizeSettings({ vibration: 'no' }).vibration).toBe(true);
    expect(sanitizeSettings({ dailyGoal: 7 }).dailyGoal).toBe(10);
    expect(sanitizeSettings({ dailyGoal: '5' }).dailyGoal).toBe(10);
    expect(sanitizeSettings({ dailyGoal: null }).dailyGoal).toBe(10);
  });
});

describe('sanitizeSettings blunderCheck', () => {
  it('defaults to on, keeps false, and ignores non-booleans', () => {
    expect(sanitizeSettings({}).blunderCheck).toBe(true);
    expect(sanitizeSettings({ blunderCheck: false }).blunderCheck).toBe(false);
    expect(sanitizeSettings({ blunderCheck: true }).blunderCheck).toBe(true);
    expect(sanitizeSettings({ blunderCheck: 'no' }).blunderCheck).toBe(true);
    expect(sanitizeSettings({ blunderCheck: 0 }).blunderCheck).toBe(true);
  });
});

describe('migrateLegacy', () => {
  it('maps the v1 localStorage flags', () => {
    expect(migrateLegacy({ muted: '1', autoNext: '1' })).toMatchObject({ sound: false, autoAdvance: true });
    expect(migrateLegacy({ muted: null, autoNext: null })).toEqual(DEFAULT_SETTINGS);
  });
});

describe('boardTheme', () => {
  it('finds a palette and falls back to the first', () => {
    expect(boardTheme('glacier').label).toBe('Glacier');
    expect(boardTheme('nope' as never)).toBe(BOARD_THEMES[0]);
    expect(new Set(BOARD_THEMES.map((t) => t.id)).size).toBe(BOARD_THEMES.length);
  });
});
