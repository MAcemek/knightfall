/** Pure settings model (no React, no IndexedDB) so it is easy to unit-test. */

export type BoardThemeId = 'tide' | 'ember' | 'dusk' | 'glacier';
export type AnimSpeed = 'normal' | 'fast' | 'off';

/** Which games ask for your own review before the engine runs. 'slow' = rapid, Daily, classical and bot games. */
export type SelfReviewMode = 'off' | 'slow' | 'all';

export const SELF_REVIEW_MODES: readonly { id: SelfReviewMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'slow', label: 'Slow games' },
  { id: 'all', label: 'All games' },
];

export const DAILY_GOALS = [0, 5, 10, 20] as const;
/** Puzzles to solve per day; 0 = off. */
export type DailyGoal = (typeof DAILY_GOALS)[number];

export interface Settings {
  /** Sound effects on/off. */
  sound: boolean;
  /** Master volume, 0..1. */
  volume: number;
  boardTheme: BoardThemeId;
  /** 'fast' shortens decorative motion, 'off' disables it. Never affects game timers. */
  animSpeed: AnimSpeed;
  /** Rank/file labels on the board. */
  showCoords: boolean;
  /** Rated puzzles: load the next puzzle automatically after a solve. */
  autoAdvance: boolean;
  /** Queue a move while the opponent is replying (puzzles, Rush, Battle). */
  premoves: boolean;
  /** Add mistakes from analysed games to Train automatically. */
  autoGamePuzzles: boolean;
  /** Review a game yourself before the engine does. */
  selfReview: SelfReviewMode;
  /** Short buzz on right and wrong moves (Android only). */
  vibration: boolean;
  /** Daily puzzle goal shown on Home; 0 = off. */
  dailyGoal: DailyGoal;
  /** Bot games: hold each move until checks, captures and threats are ticked. */
  blunderCheck: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  volume: 1,
  boardTheme: 'tide',
  animSpeed: 'normal',
  showCoords: true,
  autoAdvance: false,
  premoves: true,
  autoGamePuzzles: true,
  selfReview: 'off',
  vibration: true,
  dailyGoal: 10,
  blunderCheck: true,
};

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  light: string;
  dark: string;
}

/** Board palettes, all original to Knightfall. 'tide' is the v1 look. */
export const BOARD_THEMES: readonly BoardTheme[] = [
  { id: 'tide', label: 'Tide', light: '#dfe6e3', dark: '#6b8f8d' },
  { id: 'ember', label: 'Ember', light: '#f3e4cf', dark: '#b8744a' },
  { id: 'dusk', label: 'Dusk', light: '#dcd8ee', dark: '#7b6fae' },
  { id: 'glacier', label: 'Glacier', light: '#e2ecf5', dark: '#5c84ad' },
];

export const ANIM_SPEEDS: readonly { id: AnimSpeed; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'fast', label: 'Fast' },
  { id: 'off', label: 'Off' },
];

export function boardTheme(id: BoardThemeId): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Coerce anything (old/corrupt stored value) into a valid Settings object. Unknown fields are dropped. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  const volume = typeof r.volume === 'number' && Number.isFinite(r.volume) ? Math.min(1, Math.max(0, r.volume)) : d.volume;
  return {
    sound: typeof r.sound === 'boolean' ? r.sound : d.sound,
    volume,
    boardTheme: BOARD_THEMES.some((t) => t.id === r.boardTheme) ? (r.boardTheme as BoardThemeId) : d.boardTheme,
    animSpeed: ANIM_SPEEDS.some((s) => s.id === r.animSpeed) ? (r.animSpeed as AnimSpeed) : d.animSpeed,
    showCoords: typeof r.showCoords === 'boolean' ? r.showCoords : d.showCoords,
    autoAdvance: typeof r.autoAdvance === 'boolean' ? r.autoAdvance : d.autoAdvance,
    premoves: typeof r.premoves === 'boolean' ? r.premoves : d.premoves,
    autoGamePuzzles: typeof r.autoGamePuzzles === 'boolean' ? r.autoGamePuzzles : d.autoGamePuzzles,
    selfReview: SELF_REVIEW_MODES.some((m) => m.id === r.selfReview) ? (r.selfReview as SelfReviewMode) : d.selfReview,
    vibration: typeof r.vibration === 'boolean' ? r.vibration : d.vibration,
    dailyGoal: DAILY_GOALS.some((g) => g === r.dailyGoal) ? (r.dailyGoal as DailyGoal) : d.dailyGoal,
    blunderCheck: typeof r.blunderCheck === 'boolean' ? r.blunderCheck : d.blunderCheck,
  };
}

/** First-run settings from the v1 localStorage flags ('kf:muted', 'kf:puzzles:autoNext'). */
export function migrateLegacy(legacy: { muted: string | null; autoNext: string | null }): Settings {
  return { ...DEFAULT_SETTINGS, sound: legacy.muted !== '1', autoAdvance: legacy.autoNext === '1' };
}
