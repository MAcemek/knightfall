import type { Lesson } from './types.ts';

/** One chunk per lesson, fetched when it is opened. */
export const LESSON_LOADERS: Record<string, () => Promise<{ default: Lesson }>> = {
  'italian-game': () => import('./italian-game.ts'),
  'caro-kann': () => import('./caro-kann.ts'),
  'london-system': () => import('./london-system.ts'),
  'qgd': () => import('./qgd.ts'),
  'four-knights': () => import('./four-knights.ts'),
  'scandinavian': () => import('./scandinavian.ts'),
  'scotch-game': () => import('./scotch-game.ts'),
  'two-knights': () => import('./two-knights.ts'),
  'queens-gambit': () => import('./queens-gambit.ts'),
  'ruy-lopez': () => import('./ruy-lopez.ts'),
  'french-defense': () => import('./french-defense.ts'),
  'petrov': () => import('./petrov.ts'),
  'slav-defense': () => import('./slav-defense.ts'),
  'vienna-game': () => import('./vienna-game.ts'),
  'sicilian-alapin': () => import('./sicilian-alapin.ts'),
  'english-opening': () => import('./english-opening.ts'),
  'pirc-defense': () => import('./pirc-defense.ts'),
  'kings-gambit': () => import('./kings-gambit.ts'),
  'sicilian-open': () => import('./sicilian-open.ts'),
  'sicilian-dragon': () => import('./sicilian-dragon.ts'),
  'kings-indian': () => import('./kings-indian.ts'),
  'nimzo-indian': () => import('./nimzo-indian.ts'),
  'catalan': () => import('./catalan.ts'),
  'dutch-defense': () => import('./dutch-defense.ts'),
};
