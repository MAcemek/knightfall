import { addDays, type Puzzle } from '@knightfall/core';
import { isDateKey } from '../../shared/localDate.ts';
import { themeLabel } from '../../shared/themes.ts';
import type { MotifRow } from '../analysis/insights/insightsLogic.ts';
import { THEME_GUIDES } from '../train/themeGuides.ts';

/** The pattern drill (/coach/patterns) and the patterns of your own games. No React and no storage here. */

export type PatternSet = 'tactics' | 'mates';
export type Rng = () => number;

/** Exact Lichess theme tags. */
export const PATTERN_SETS: Readonly<Record<PatternSet, readonly string[]>> = {
  tactics: ['fork', 'pin', 'skewer', 'discoveredAttack', 'deflection', 'attraction', 'hangingPiece', 'trappedPiece', 'backRankMate', 'intermezzo', 'doubleCheck', 'capturingDefender'],
  mates: ['backRankMate', 'smotheredMate', 'anastasiaMate', 'arabianMate', 'operaMate', 'epauletteMate', 'pillsburysMate', 'hookMate', 'bodenMate', 'dovetailMate'],
};

export interface Pattern {
  /** The name on the answer button and the card. */
  label: string;
  /** The name inside "It is ...". */
  name: string;
  what: string;
  /** What to look for on the board. */
  clue: string;
}

const p = (label: string, name: string, what: string, clue: string): Pattern => ({ label, name, what, clue });

/** A tactic takes its text from the theme guide. */
const tactic = (id: string, name: string, label = themeLabel(id)): Pattern => p(label, name, THEME_GUIDES[id].what, THEME_GUIDES[id].tips[0]);

export const PATTERNS: Readonly<Record<string, Pattern>> = {
  // The guide's first tip is about knights only.
  fork: { ...tactic('fork', 'a fork'), clue: 'Look for two targets one piece can hit at once, such as the king and a loose piece.' },
  pin: tactic('pin', 'a pin'),
  skewer: tactic('skewer', 'a skewer'),
  discoveredAttack: tactic('discoveredAttack', 'a discovered attack'),
  deflection: tactic('deflection', 'a deflection'),
  attraction: tactic('attraction', 'an attraction'),
  hangingPiece: tactic('hangingPiece', 'a hanging piece'),
  trappedPiece: tactic('trappedPiece', 'a trapped piece'),
  intermezzo: tactic('intermezzo', 'an in-between move', 'In-between move'),
  doubleCheck: tactic('doubleCheck', 'a double check', 'Double check'),
  capturingDefender: tactic('capturingDefender', 'removing the defender', 'Removing the defender'),
  backRankMate: p('Back rank mate', 'a back rank mate',
    "A rook or queen mates on the last rank, and the king's own pawns block the way out.",
    'Look for a king with pawns in front of it that have not moved.'),
  smotheredMate: p('Smothered mate', 'a smothered mate',
    'A knight mates a king that is boxed in by its own pieces.',
    'Look for a king whose own pieces fill the squares around it, and a knight that can reach it.'),
  anastasiaMate: p("Anastasia's mate", "Anastasia's mate",
    'A knight takes away the escape squares, and a rook or queen mates along the edge file.',
    'Look for a king on the edge file with its own pawn beside it, and a knight that can cover its other squares, often from e7.'),
  arabianMate: p('Arabian mate', 'an Arabian mate',
    'A rook mates right next to the cornered king, protected by a knight that also covers the escape square.',
    'Look for a king in the corner and a knight two diagonal squares away from that corner.'),
  operaMate: p('Opera mate', 'the Opera mate',
    'A rook mates right next to the king, often on the back rank, protected by a bishop.',
    'Look for your bishop guarding a square next to the king where your rook can land with check.'),
  epauletteMate: p('Epaulette mate', 'an epaulette mate',
    "The king's own pieces, often rooks at its sides like shoulder pads, block its way out, and a queen or rook mates.",
    'Look for a king with its own pieces right beside it, often rooks, that leave it little room.'),
  pillsburysMate: p("Pillsbury's mate", "Pillsbury's mate",
    'A rook mates, often along the back rank, while a bishop covers the squares the king would run to.',
    'Look for your bishop already covering a square the king needs, and a rook that can give check.'),
  hookMate: p('Hook mate', 'a hook mate',
    'A rook mates next to the king, protected by a knight that a pawn protects.',
    'Look for a rook, a knight and a pawn that can support each other in a chain next to the king.'),
  bodenMate: p("Boden's mate", "Boden's mate",
    'Two bishops on crossing diagonals mate a king that is blocked by its own pieces.',
    'Look for a king hemmed in by its own pieces and two of your bishops that can reach crossing diagonals.'),
  dovetailMate: p('Dovetail mate', 'a dovetail mate',
    'A queen mates diagonally next to the king, and its two free squares are blocked by its own pieces.',
    'Look for a king with two of its own pieces on one side, and a protected square diagonally next to it on the other side for your queen.'),
};

/** "Right. It is a fork." */
export function resultLine(id: string, right: boolean): string {
  return `${right ? 'Right' : 'Not quite'}. It is ${PATTERNS[id].name}.`;
}

/** The one pattern of the set the puzzle is tagged with; null when it has none or several. */
export function usable(puzzle: Pick<Puzzle, 'themes'>, set: PatternSet): string | null {
  const have = PATTERN_SETS[set].filter((id) => puzzle.themes.includes(id));
  return have.length === 1 ? have[0] : null;
}

/** Patterns that look too much alike to be offered beside each other. */
const CONFUSABLE: readonly (readonly string[])[] = [
  ['deflection', 'attraction', 'capturingDefender'],
  ['discoveredAttack', 'doubleCheck'],
  ['operaMate', 'pillsburysMate', 'backRankMate'],
  ['arabianMate', 'hookMate'],
  ['anastasiaMate', 'hookMate'],
];

export function confusable(a: string, b: string): boolean {
  return CONFUSABLE.some((g) => g.includes(a) && g.includes(b));
}

function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Four answers in random order: the right one and three that are neither a tag of the puzzle nor easy to confuse with it. */
export function options(answer: string, puzzle: Pick<Puzzle, 'themes'>, set: PatternSet, rng: Rng): string[] {
  const others = PATTERN_SETS[set].filter((id) => id !== answer && !puzzle.themes.includes(id) && !confusable(answer, id));
  return shuffle([answer, ...shuffle(others, rng).slice(0, 3)], rng);
}

/* ---------- results ---------- */

/** Answers remembered per pattern. */
const KEEP_RESULTS = 10;
/** Days of answer counts remembered. */
const KEEP_DAYS = 60;

export interface PatternStats {
  /** Per pattern, the last results as '1' (right) and '0', newest last. */
  stats: Record<string, string>;
  /** Answers per local day. */
  days: Record<string, number>;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function sanitizePatternStats(raw: unknown): PatternStats {
  const out: PatternStats = { stats: {}, days: {} };
  if (!isObject(raw)) return out;
  if (isObject(raw.stats)) {
    for (const [id, v] of Object.entries(raw.stats)) {
      if (Object.hasOwn(PATTERNS, id) && typeof v === 'string' && /^[01]+$/.test(v)) out.stats[id] = v.slice(-KEEP_RESULTS);
    }
  }
  if (isObject(raw.days)) {
    for (const [date, n] of Object.entries(raw.days)) {
      if (isDateKey(date) && typeof n === 'number' && Number.isInteger(n) && n > 0) out.days[date] = n;
    }
  }
  return out;
}

export function recordPattern(stats: PatternStats, id: string, right: boolean, dateKey: string): PatternStats {
  const first = addDays(dateKey, 1 - KEEP_DAYS);
  const days = Object.fromEntries(Object.entries(stats.days).filter(([d]) => d >= first));
  days[dateKey] = (days[dateKey] ?? 0) + 1;
  return { stats: { ...stats.stats, [id]: `${stats.stats[id] ?? ''}${right ? '1' : '0'}`.slice(-KEEP_RESULTS) }, days };
}

export type PatternLevel = 'new' | 'learning' | 'known';

export function level(results: string | undefined): PatternLevel {
  if (!results) return 'new';
  const right = [...results].filter((c) => c === '1').length;
  return results.length >= 5 && right / results.length >= 0.8 ? 'known' : 'learning';
}

/** The next pattern to ask: unknown ones come up more, the focus theme twice as often, never the same twice in a row. */
export function nextPattern(stats: PatternStats, set: PatternSet, focus: string | null, previous: string | null, rng: Rng): string {
  const ids = PATTERN_SETS[set].filter((id) => id !== previous);
  const weights = ids.map((id) => (level(stats.stats[id]) === 'known' ? 1 : 3) * (id === focus ? 2 : 1));
  let left = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) {
    left -= weights[i];
    if (left < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

/** Naming a pattern should be quick, so the puzzles are a bit below the player's rating. */
export function puzzleRatingFor(rating: number): number {
  return Math.max(500, Math.min(1800, rating - 200));
}

/** Questions in one round of the drill, and the daily goal on the Today card. */
export const PATTERN_DAY = 10;

/* ---------- from your games ---------- */

export interface GamePattern {
  label: string;
  count: number;
  games: number;
  theme: string | null;
  /** The review page of the latest game with this mistake. */
  href: string;
  /** Where to practise it. */
  practise: string;
}

/** One reviewed game's own mistake rows. */
export interface GameMotifs {
  playedAt: number;
  motifs: readonly MotifRow[];
}

/** Mistakes without a theme of their own that the blunder check trains. The vague ones (drifting, letting a win go) are no pattern to learn. */
const BLUNDER_CHECK: ReadonlySet<string> = new Set(['loses-material', 'misses-material']);

/** The three mistakes made most often, twice at least, that can be practised. */
export function gamePatterns(motifs: readonly MotifRow[], perGame: readonly GameMotifs[]): GamePattern[] {
  const newestFirst = [...perGame].sort((a, b) => b.playedAt - a.playedAt);
  return motifs
    .filter((m) => m.count >= 2 && (m.theme !== null || BLUNDER_CHECK.has(m.motif)))
    .slice(0, 3)
    .map((m) => {
      const latest = newestFirst.flatMap((g) => g.motifs).find((x) => x.motif === m.motif);
      return {
        label: `You ${m.label.charAt(0).toLowerCase()}${m.label.slice(1)}`,
        count: m.count,
        games: m.games,
        theme: m.theme,
        href: (latest ?? m).examples[0].href,
        practise: m.theme ? `/train/theme/${m.theme}` : '/train/blunder-check',
      };
    });
}
