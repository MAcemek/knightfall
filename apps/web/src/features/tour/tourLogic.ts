/** Rules of the tour: the steps for each layout, who is offered it, and where the card goes. No DOM. */

export type TourLayout = 'phone' | 'desktop';
/** `target` is the data-tour value of the element to spotlight; null is a centred card with no spotlight. */
export interface TourStep {
  id: string;
  target: string | null;
  title: string;
  body: string;
}
export interface TourState {
  status: 'done' | 'skipped';
  at: number;
}
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const WELCOME: TourStep = {
  id: 'welcome',
  target: null,
  title: 'Welcome to Knightfall',
  body: 'A free chess trainer. This quick tour shows where everything is. It takes about a minute.',
};
const DONE: TourStep = {
  id: 'done',
  target: null,
  title: "You're all set",
  body: 'Start with a puzzle, or look around on your own. You can take this tour again from Settings.',
};

const ITEMS: Record<string, { title: string; body: string }> = {
  home: { title: 'Home', body: "Your start page: today's goal, the daily puzzle and shortcuts to everything else." },
  puzzles: { title: 'Puzzles', body: 'Rated puzzles picked for your level. Solve them to raise your puzzle rating.' },
  train: {
    title: 'Train',
    body: 'Practise one idea at a time: tactics themes, My mistakes (puzzles you missed, from your games and your weak themes), openings, endgames and club assignments. Nothing here changes your rating.',
  },
  play: { title: 'Play', body: 'Whole games: bot games, the computer in eight variants, or two players over the board on one device.' },
  battle: {
    title: 'Battle',
    body: "Race a friend or your whole club on the same puzzles. Share your code, or type a friend's code to challenge them.",
  },
  daily: { title: 'Daily', body: 'One puzzle a day, the same for everyone. Solve it each day to keep your streak.' },
  rush: { title: 'Rush', body: 'Solve as many puzzles as you can against the clock. Three mistakes and the run is over.' },
  analysis: { title: 'Review', body: 'Paste or import a game from Lichess or chess.com. The engine shows your best and worst moves, and Key moments jumps straight to the turning points.' },
  coach: { title: 'Coach', body: 'A 12-week plan with a short list of things to do each day.' },
  more: { title: 'More', body: 'Play, Train, Daily, Rush, Custom puzzles, Coach, Stats and Settings are in here.' },
  settings: { title: 'Settings', body: 'Sound, board look, vibration, your daily goal and backups.' },
};

const ORDER: Record<TourLayout, string[]> = {
  phone: ['home', 'puzzles', 'analysis', 'battle', 'more'],
  desktop: ['home', 'puzzles', 'train', 'play', 'battle', 'daily', 'rush', 'analysis', 'coach', 'settings'],
};

export function tourSteps(layout: TourLayout): TourStep[] {
  return [WELCOME, ...ORDER[layout].map((id) => ({ id, target: id, ...ITEMS[id] })), DONE];
}

const OFFER_UP_TO = 10;

/**
 * Offered after the first activity, to someone who has not finished or skipped it. `activity` counts attempts, battles
 * and dailies; past a few, the player already knows the app.
 */
export function shouldOfferTour(s: { tourState: TourState | null; activity: number }): boolean {
  return !s.tourState && s.activity > 0 && s.activity <= OFFER_UP_TO;
}

export function isTourState(x: unknown): x is TourState {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (o.status === 'done' || o.status === 'skipped') && typeof o.at === 'number' && Number.isFinite(o.at);
}

const clamp = (v: number, size: number, max: number, gutter: number) => Math.max(gutter, Math.min(v, max - gutter - size));

/** Where the card goes (CSS px): beside the spotlight when there is one, centred when there is not. Always inside the gutters. */
export function placeCard(a: {
  target: Rect | null;
  card: { width: number; height: number };
  viewport: { width: number; height: number };
  gutter?: number;
  gap?: number;
}): { left: number; top: number; side: 'above' | 'below' | 'right' | 'center' } {
  const { target, card, viewport } = a;
  const gutter = a.gutter ?? 16;
  const gap = a.gap ?? 12;
  const at = (left: number, top: number, side: 'above' | 'below' | 'right' | 'center') => ({
    left: clamp(left, card.width, viewport.width, gutter),
    top: clamp(top, card.height, viewport.height, gutter),
    side,
  });
  if (!target) return at((viewport.width - card.width) / 2, (viewport.height - card.height) / 2, 'center');
  const cx = target.left + target.width / 2;
  const cy = target.top + target.height / 2;
  if (cy > viewport.height * 0.6) return at(cx - card.width / 2, target.top - gap - card.height, 'above');
  // The desktop sidebar: the card opens to the right of the link.
  if (target.left + target.width < viewport.width * 0.3) return at(target.left + target.width + gap, cy - card.height / 2, 'right');
  return at(cx - card.width / 2, target.top + target.height + gap, 'below');
}
