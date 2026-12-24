import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { coachBestText, coachExplainText, coachMoveText, moveSentence, showsBestMove, type AnalysedMove, type EvalScore, type FindNote, type MoveClass, type PositionEval, type Side } from '@knightfall/core';
import { MOVE_CLASS_META, MoveGlyph } from '../../../shared/analysis/index.ts';
import { Button, Icons } from '../../../shared/ui.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { EvalGraph, MoveList, TokenGlyph, type GraphDot } from './parts.tsx';
import { capitalise, figurineSan, formatScore, LINE_SPEED_LABEL, LINE_START_TEXT, keyMomentLabel, lineClamps, lineStepText, variationTokens, type LineRow, type LineSpeed, type LineToken } from './reviewExtras.ts';
import { HIDE_SCROLLBAR, useRowScroll } from './rowScroll.ts';
import { phaseMarks, type GraphGeometry } from './reviewLogic.ts';
import type { RetryTone } from './retryLogic.ts';
import { formatSpent } from './timeLogic.ts';
import type { VariationCoach } from './variationLogic.ts';

export function NavButton({ label, onClick, disabled, active, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-12 flex-1 items-center justify-center rounded-xl text-ink-100 transition-colors hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 disabled:pointer-events-none disabled:opacity-35 ${active ? 'bg-ink-700' : 'bg-ink-800'}`}
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

/** First / back / play / next / last. Rendered under the board on phones and at the bottom of the panel on desktop. */
export function ReviewNav(p: { explore: boolean; lineMode?: boolean; ply: number; count: number; playing: boolean; onFirst: () => void; onBack: () => void; onNext: () => void; onLast: () => void; onTogglePlay: () => void }) {
  return (
      <div className="flex items-center gap-2" role="group" aria-label={p.lineMode ? 'Line navigation' : 'Move navigation'}>
        <NavButton label={p.lineMode ? 'First step' : 'First move'} onClick={p.onFirst} disabled={!p.explore && p.ply === 0}>
          <path d="M6 5v14M19 5l-9 7 9 7z" />
        </NavButton>
        <NavButton label={p.lineMode ? 'Previous step' : 'Previous move'} onClick={p.onBack} disabled={!!p.lineMode && p.ply === 0}>
          <path d="M17 5l-9 7 9 7z" />
        </NavButton>
        <NavButton label={p.lineMode ? (p.playing ? 'Pause line' : 'Play line') : p.playing ? 'Pause autoplay' : 'Play automatically'} onClick={p.onTogglePlay} active={p.playing} disabled={!!p.explore}>
          {p.playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}
        </NavButton>
        <NavButton label={p.lineMode ? 'Next step' : 'Next move'} onClick={p.onNext} disabled={false}>
          <path d="M7 5l9 7-9 7z" />
        </NavButton>
        <NavButton label={p.lineMode ? 'Last step' : 'Last move'} onClick={p.onLast} disabled={!p.explore && p.ply >= p.count}>
          <path d="M18 5v14M5 5l9 7-9 7z" />
        </NavButton>
      </div>
  );
}

/** What the bubble shows under the headline. */
export type TipMode = 'move' | 'explain' | 'best';

/** The Explain or Best line shown next to the board: one row per move with the idea behind it. */
export interface LineView {
  kind: 'explain' | 'best';
  rows: LineRow[];
  /** The same moves with move numbers, for the phone strip. */
  tokens: LineToken[];
  /** The step on the board: -1 = the position before the line, rows.length - 1 = its last move. */
  current: number;
  paused: boolean;
  /** Evaluation of the line (White's view), shown in its title. */
  score: EvalScore | undefined;
  terminal: PositionEval['terminal'];
  /** Pace of the nav Play button, cycled by the speed chip. */
  speed: LineSpeed;
  onSpeed: () => void;
  /** The line is playing by itself. */
  playing: boolean;
  onTogglePlay: () => void;
}

const LINE_TITLE: Record<LineView['kind'], string> = { explain: 'Opponent line', best: 'Best line' };
const lineTitle = (l: LineView) => `${LINE_TITLE[l.kind]} ${formatScore(l.score, l.terminal)}`;

/** Slow / Normal / Fast: how fast the Play button walks the line. */
function SpeedChip({ speed, onClick, className = '', small = false }: { speed: LineSpeed; onClick: () => void; className?: string; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Play speed: ${LINE_SPEED_LABEL[speed]}. Tap to change.`}
      className={`inline-flex ${small ? 'h-5' : 'h-6'} shrink-0 items-center rounded-md bg-ink-700 px-1.5 text-[11px] font-extrabold text-ink-100 hover:bg-ink-600 focus-visible:outline-2 focus-visible:outline-ember-400 ${className}`}
    >
      {LINE_SPEED_LABEL[speed]}
    </button>
  );
}

/** Desktop: the moves of the line with a note each, the current one highlighted. Same height as the move list. */
function LineList({ line, onSelect }: { line: LineView; onSelect: (index: number) => void }) {
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Scroll only the list, never the window (same reason as the move list).
    const c = box.current;
    const el = c?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!c || !el) return;
    const cr = c.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.top < cr.top) c.scrollTop += er.top - cr.top - 4;
    else if (er.bottom > cr.bottom) c.scrollTop += er.bottom - cr.bottom + 4;
  }, [line.current]);
  return (
    <div>
      <div className="mb-1 flex h-7 items-center justify-between gap-2">
        <span className="truncate text-sm font-extrabold text-ink-100">{lineTitle(line)}</span>
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-ink-400 xl:inline">Next steps through it</span>
          <SpeedChip speed={line.speed} onClick={line.onSpeed} />
        </div>
      </div>
    <ul ref={box} className="h-40 space-y-0.5 overflow-y-auto overscroll-contain pr-1 [overflow-anchor:none] lg:h-[12.25rem]" aria-label={lineTitle(line)}>
      {line.rows.map((r, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => onSelect(i)}
            aria-current={i === line.current ? 'step' : undefined}
            aria-label={r.note ? `${r.label}, ${r.note}` : r.label}
            className={`grid min-h-9 w-full grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 ${i === line.current ? 'bg-ink-700 ring-1 ring-ember-400' : ''}`}
          >
            <span className="whitespace-nowrap font-mono font-bold text-ink-100">{r.label}</span>
            <span className="min-w-0 break-words text-ink-300">{r.note ? capitalise(r.note) : ''}</span>
          </button>
        </li>
      ))}
    </ul>
    </div>
  );
}

/** Which of the action buttons are usable / lit. All four are always rendered so nothing moves between moves. */
export interface ReviewActions {
  canExplain: boolean;
  canBest: boolean;
  canRetry: boolean;
  canNext: boolean;
  /** "Done" at the last key moment, else "Next". */
  nextLabel: 'Next' | 'Done';
  explainOn: boolean;
  bestOn: boolean;
  retryOn: boolean;
}

/** Key-moments mode: `index` is the 1-based number of the shown key moment, 0 when the shown move is not one. */
export interface KeyMomentsView {
  on: boolean;
  index: number;
  total: number;
  toggle: () => void;
}

/** Filter chip state: stepping through one side's moves of one class. */
export interface ClassFilterView {
  side: Side;
  cls: MoveClass;
  /** 1-based position of the shown move in the list, 0 when it is not one of them. */
  index: number;
  total: number;
}

const ON = 'ring-2 ring-ember-400';

/**
 * Explain | Best | Retry | Next. A fixed four-column grid of 52px buttons: Retry is greyed out (not removed)
 * on moves that cannot be retried, so Next never changes position. Phones show the same row above the nav bar.
 */
export function ActionRow({ a, onExplain, onBest, onRetry, onNext, className = '' }: { a: ReviewActions; onExplain: () => void; onBest: () => void; onRetry: () => void; onNext: () => void; className?: string }) {
  return (
    <div className={`grid grid-cols-4 gap-2 ${className}`} role="group" aria-label="Move coaching">
      <Button size="dock" variant="secondary" disabled={!a.canExplain} aria-pressed={a.explainOn} className={a.explainOn ? ON : ''} onClick={onExplain}>
        {Icons.bulb('h-5 w-5')}
        Explain
      </Button>
      <Button size="dock" variant="secondary" disabled={!a.canBest} aria-pressed={a.bestOn} className={a.bestOn ? ON : ''} onClick={onBest}>
        {Icons.target('h-5 w-5')}
        Best
      </Button>
      <Button size="dock" variant="secondary" disabled={!a.canRetry} aria-pressed={a.retryOn} className={a.retryOn ? ON : ''} onClick={onRetry}>
        {Icons.retry('h-5 w-5')}
        Retry
      </Button>
      <Button size="dock" variant="good" disabled={!a.canNext} onClick={onNext}>
        {Icons.next('h-5 w-5')}
        {a.nextLabel}
      </Button>
    </div>
  );
}

/**
 * Phones: ONE row under the board: a narrow Back, then Explain | Best | Retry | Next (Next the widest, green). Back
 * does what the nav bar's Back does in each state (game move, variation step, line step); first / last / game autoplay
 * are desktop only. Retry is greyed out, not removed, so Next never changes position.
 */
export function PhoneDock({ a, backDisabled, onBack, onExplain, onBest, onRetry, onNext }: { a: ReviewActions; backDisabled: boolean; onBack: () => void; onExplain: () => void; onBest: () => void; onRetry: () => void; onNext: () => void }) {
  return (
    <div className="grid grid-cols-[3rem_repeat(3,minmax(0,1fr))_minmax(0,1.35fr)] gap-1.5" role="group" aria-label="Move coaching">
      <button
        type="button"
        aria-label="Previous"
        title="Previous"
        onClick={onBack}
        disabled={backDisabled}
        className="flex h-[3.25rem] items-center justify-center rounded-xl bg-ink-800 text-ink-100 transition-colors hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 disabled:pointer-events-none disabled:opacity-35"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" aria-hidden>
          <path d="M17 5l-9 7 9 7z" />
        </svg>
      </button>
      <Button size="dock" variant="secondary" disabled={!a.canExplain} aria-pressed={a.explainOn} className={a.explainOn ? ON : ''} onClick={onExplain}>
        {Icons.bulb('h-5 w-5')}
        Explain
      </Button>
      <Button size="dock" variant="secondary" disabled={!a.canBest} aria-pressed={a.bestOn} className={a.bestOn ? ON : ''} onClick={onBest}>
        {Icons.target('h-5 w-5')}
        Best
      </Button>
      <Button size="dock" variant="secondary" disabled={!a.canRetry} aria-pressed={a.retryOn} className={a.retryOn ? ON : ''} onClick={onRetry}>
        {Icons.retry('h-5 w-5')}
        Retry
      </Button>
      <Button size="dock" variant="good" disabled={!a.canNext} onClick={onNext}>
        {Icons.next('h-5 w-5')}
        {a.nextLabel}
      </Button>
    </div>
  );
}

/**
 * Phones: the coach on the variation move, the variation as a row of tappable moves (the current one lit) and Back to
 * game, all inside the bubble's fixed height.
 */
function VariationBody({ v }: { v: NonNullable<Parameters<typeof PhoneCoach>[0]['variation']> }) {
  const tokens = variationTokens(v.startFen, v.sans);
  const row = useRef<HTMLDivElement>(null);
  useRowScroll(row, '[aria-current="true"]', [v.cursor, v.sans.length]);
  const { move, headline, tip, best } = v.coach;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-extrabold leading-6 text-ink-900">
          {move && <MoveGlyph cls={move.class} size={18} title={MOVE_CLASS_META[move.class].label} />}
          <span className="truncate" aria-live="polite">{headline ?? 'Variation'}</span>
        </div>
        <button type="button" onClick={v.onBack} aria-label="Back to game" className="shrink-0 rounded-md bg-ember-500 px-2.5 py-1 text-xs font-extrabold text-ink-950 hover:bg-ember-400">
          Back<span className="max-[359px]:hidden"> to game</span>
        </button>
      </div>
      <div ref={row} className={`mt-0.5 flex flex-nowrap items-center gap-0.5 overflow-x-auto overscroll-contain font-mono text-[13px] ${HIDE_SCROLLBAR}`} role="group" aria-label="Variation moves">
        {tokens.map((t, i) => (
          <button
            key={i}
            type="button"
            onClick={() => v.onCursor(i + 1)}
            aria-current={v.cursor === i + 1 ? 'true' : undefined}
            className={`h-7 shrink-0 rounded px-1.5 font-bold ${v.cursor === i + 1 ? 'bg-violet-400/30 text-ink-900' : 'text-ink-800 hover:bg-ink-100'}`}
          >
            {t.prefix && <span className="mr-0.5 font-medium text-ink-400">{t.prefix}</span>}
            <TokenGlyph move={v.labels[i]} />
            {t.san}
          </button>
        ))}
      </div>
      {move && best ? (
        <div className="flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium leading-4 text-ink-700">
          <span className="min-w-0 truncate">
            Best was <span className="font-bold text-ink-900">{figurineSan(best, move.color)}</span>
          </span>
          <span aria-hidden>{'·'}</span>
          <button type="button" onClick={v.onShowBest} className="shrink-0 rounded-md bg-good-500 px-2 text-xs font-extrabold leading-4 text-ink-950 hover:bg-good-400">
            Show
          </button>
        </div>
      ) : (
        tip && <p className="line-clamp-1 text-[13px] font-medium leading-4 text-ink-700" title={tip}>{tip}</p>
      )}
    </div>
  );
}

const RETRY_TITLE: Record<RetryTone, string> = { ask: 'text-ink-900', bad: 'text-bad-600', good: 'text-ember-600', best: 'text-good-600' };

/**
 * Phones only (lg:hidden): the coach bubble above the board, compact and a FIXED height (5.5rem) so the board and the
 * buttons never move whatever the move, tip or mode. Desktop keeps the bubble in the panel.
 */
export const PhoneCoach = memo(function PhoneCoach(props: {
  move: AnalysedMove | null;
  /** How hard the best move was to find, for the shown game move. */
  find: FindNote | null;
  evalAfter: PositionEval | undefined;
  bestLine: string[];
  previewing: boolean;
  exploring: boolean;
  /** The variation being explored: its moves are tappable in the bubble. */
  variation: {
    startFen: string;
    sans: string[];
    cursor: number;
    onCursor: (c: number) => void;
    onBack: () => void;
    coach: VariationCoach;
    labels: readonly (AnalysedMove | null)[];
    onShowBest: () => void;
  } | null;
  perspective: Side | null;
  tipMode: TipMode;
  /** The Explain or Best line: the bubble shows the note of the current step. */
  line: LineView | null;
  retry: { title: string; text: string; tone: RetryTone } | null;
  onShowLine: () => void;
  onShowAnswer: () => void;
}) {
  const { move, evalAfter, bestLine, previewing, exploring, tipMode, retry, line } = props;
  const stepRow = line && line.current >= 0 ? line.rows[Math.min(line.current, line.rows.length - 1)] : null;
  const bestSan = move?.best && move.best.uci !== move.uci ? move.best.san : null;
  const chip =
    move && !exploring && !line ? (
      <span className="rounded-md bg-ink-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink-100" aria-label={`Evaluation ${formatScore(evalAfter?.score, evalAfter?.terminal)}`}>
        {formatScore(evalAfter?.score, evalAfter?.terminal)}
      </span>
    ) : undefined;
  const tip = move ? coachMoveText(move, move.insight, props.perspective) : '';
  const longTip = move
    ? tipMode === 'explain'
      ? coachExplainText(move, move.insight, props.perspective) || tip
      : tipMode === 'best'
        ? coachBestText(move, move.insight, props.perspective) || tip
        : ''
    : '';
  const shownTip = longTip || tip;
  const find = longTip || line ? null : props.find;
  const bestRow = !!move && !longTip && showsBestMove(move.class) && !!bestSan;
  // What the open line says under the headline, and how the three free lines are shared between it and the explanation.
  const stepText = !line ? '' : stepRow ? lineStepText(line.current, line.rows.length, stepRow.label, stepRow.note) : LINE_START_TEXT;
  const clamp = lineClamps(stepText);
  const headline = move && (
    <div className={`flex items-center gap-1.5 text-[14px] font-bold leading-5 ${line ? 'pr-[4.75rem]' : 'pr-12'}`}>
      <MoveGlyph cls={move.class} size={18} title={MOVE_CLASS_META[move.class].label} />
      <span className="truncate">{moveSentence(figurineSan(move.san, move.color), move.class)}</span>
    </div>
  );

  const body = (() => {
    if (exploring) return props.variation ? <VariationBody v={props.variation} /> : null;
    if (!move) return <p className="line-clamp-3 text-[13px] font-medium leading-4 text-ink-700">Starting position. Press Next to step through the game.</p>;
    if (retry) {
      return (
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate text-[14px] font-extrabold leading-5 ${RETRY_TITLE[retry.tone]}`}>{retry.title}</span>
            <button type="button" onClick={props.onShowAnswer} className="shrink-0 rounded-md bg-good-500 px-2 py-0.5 text-xs font-extrabold text-ink-950 hover:bg-good-400">
              Show answer
            </button>
          </div>
          <p className="line-clamp-3 text-[13px] font-medium leading-4 text-ink-700" title={retry.text}>{retry.text}</p>
        </div>
      );
    }
    return (
      <div>
        {headline}
        {shownTip && <p className={`${clamp.tip === 2 ? 'line-clamp-2' : 'line-clamp-1'} text-[13px] font-medium leading-4 text-ink-700`} title={shownTip}>{shownTip}</p>}
        {line && (
          <p className={`${clamp.step === 2 ? 'line-clamp-2' : 'line-clamp-1'} text-[13px] font-bold leading-4 text-ink-900`} aria-live="polite" title={stepText}>
            {stepText}
          </p>
        )}
        {bestRow && bestSan && (
          <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium leading-5 text-ink-700">
            <span className={find ? 'shrink-0' : 'min-w-0 truncate'}>
              Best was <span className="font-bold text-ink-900">{figurineSan(bestSan, move.color)}</span>
            </span>
            {bestLine.length > 0 && (
              <>
                <span aria-hidden>{'·'}</span>
                <button
                  type="button"
                  onClick={props.onShowLine}
                  disabled={previewing}
                  className="shrink-0 rounded-md bg-good-500 px-2 text-xs font-extrabold leading-5 text-ink-950 hover:bg-good-400 disabled:opacity-50"
                >
                  {previewing ? 'Playing…' : 'Show'}
                </button>
              </>
            )}
            {find && (
              <>
                <span className="max-[359px]:hidden" aria-hidden>{'·'}</span>
                <span className="min-w-0 truncate text-xs font-bold text-ink-500 max-[359px]:hidden" title={find.text}>{find.short}</span>
              </>
            )}
          </div>
        )}
        {!bestRow && find?.kind === 'found' && (
          <p className="mt-0.5 truncate text-xs font-bold text-ink-500" title={find.text}>Hard find: {find.short}</p>
        )}
      </div>
    );
  })();

  const right = line ? (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={line.onTogglePlay}
        aria-label={line.playing ? 'Pause line' : 'Play line'}
        aria-pressed={line.playing}
        className="flex h-5 w-6 shrink-0 items-center justify-center rounded-md bg-ink-700 text-ink-100 hover:bg-ink-600 focus-visible:outline-2 focus-visible:outline-ember-400"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
          {line.playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}
        </svg>
      </button>
      <SpeedChip small speed={line.speed} onClick={line.onSpeed} />
    </div>
  ) : (
    chip
  );
  return (
    <CoachBubble compact right={right} className="h-[5.5rem] overflow-hidden">
      <div className="h-full overflow-hidden">{body}</div>
    </CoachBubble>
  );
});

export const ReviewView = memo(function ReviewView(props: {
  moves: readonly AnalysedMove[];
  /** Time spent on each move in ms, by ply; null when unknown. */
  times: readonly (number | null)[];
  evals: readonly (PositionEval | undefined)[];
  /** The move shown on the board (null at the start position). */
  move: AnalysedMove | null;
  /** How hard the best move was to find, for the shown game move. */
  find: FindNote | null;
  /** Position index shown / highlighted in the list. */
  ply: number;
  /** Evaluation of the position after the shown move. */
  evalAfter: PositionEval | undefined;
  bestLine: string[];
  previewing: boolean;
  /** Set while exploring a variation: replaces the coach and move list. */
  explorePanel: ReactNode | null;
  geom: GraphGeometry;
  dots: GraphDot[];
  playing: boolean;
  perspective: Side | null;
  tipMode: TipMode;
  /** The Explain or Best line, listed in place of the move list on desktop. */
  line: LineView | null;
  /** Set while Retry is active: replaces the tip. */
  retry: { title: string; text: string; tone: RetryTone } | null;
  filter: ClassFilterView | null;
  /** Key-moments toggle and position; null when the game has no key moments. */
  keyMoments: KeyMomentsView | null;
  actions: ReviewActions;
  /** Desktop: the engine lines above the move list. */
  linesPanel?: ReactNode;
  /** Fixed-height slot between the move list and the graph (add to the next Woodpecker set). */
  woodSlot?: ReactNode;
  onExplain: () => void;
  onBest: () => void;
  onRetry: () => void;
  onShowAnswer: () => void;
  onFilterStep: (dir: 1 | -1) => void;
  onFilterClear: () => void;
  onShowLine: () => void;
  onLineSelect: (index: number) => void;
  onFirst: () => void;
  onBack: () => void;
  onNext: () => void;
  onLast: () => void;
  onTogglePlay: () => void;
  onSelect: (index: number) => void;
  onSeek: (index: number) => void;
}) {
  const { moves, move, ply, evalAfter, bestLine, previewing, explorePanel, tipMode, retry, filter } = props;
  const N = moves.length;
  const phases = useMemo(() => phaseMarks(moves, props.geom), [moves, props.geom]);
  const bestSan = move?.best && move.best.uci !== move.uci ? move.best.san : null;
  const chip = move ? (
    <span className="rounded-md bg-ink-900 px-2 py-0.5 font-mono text-xs font-bold text-ink-100" aria-label={`Evaluation ${formatScore(evalAfter?.score, evalAfter?.terminal)}`}>
      {formatScore(evalAfter?.score, evalAfter?.terminal)}
    </span>
  ) : undefined;

  const tip = move ? coachMoveText(move, move.insight, props.perspective) : '';
  const longTip = move
    ? tipMode === 'explain'
      ? coachExplainText(move, move.insight, props.perspective) || tip
      : tipMode === 'best'
        ? coachBestText(move, move.insight, props.perspective) || tip
        : ''
    : '';
  const spent = move ? (props.times[move.ply] ?? null) : null;
  const find = retry || longTip || props.line ? null : props.find;
  const headline = move && (
    <div className="flex items-center gap-2">
      <MoveGlyph cls={move.class} size={22} title={MOVE_CLASS_META[move.class].label} />
      <span className={retry || longTip || find ? 'min-w-0 truncate' : ''}>{moveSentence(figurineSan(move.san, move.color), move.class)}</span>
      {spent !== null && <span className="shrink-0 font-mono text-xs font-medium text-ink-500">{formatSpent(spent)}</span>}
    </div>
  );

  /* The bubble is a fixed height: whatever the text, nothing below it moves. */
  const bubble = (() => {
    if (!move) return 'Starting position. Press Next to step through the game.';
    if (retry) {
      return (
        <div className="space-y-1.5">
          <div className={`font-extrabold ${RETRY_TITLE[retry.tone]}`}>{retry.title}</div>
          <p className="line-clamp-2 text-sm font-medium text-ink-700" title={retry.text}>{retry.text}</p>
          <button type="button" onClick={props.onShowAnswer} className="rounded-md bg-good-500 px-2 py-0.5 text-xs font-extrabold text-ink-950 hover:bg-good-400">
            Show answer
          </button>
        </div>
      );
    }
    if (longTip) {
      return (
        <div className="space-y-1.5">
          {headline}
          <p className="line-clamp-4 text-sm font-medium text-ink-700" title={longTip}>{longTip}</p>
        </div>
      );
    }
    return (
      <div className={find ? 'space-y-1 [&>:not(:last-child)]:mr-14' : 'space-y-1.5'}>
        {headline}
        {tip && <p className="line-clamp-2 text-sm font-medium text-ink-700" title={tip}>{tip}</p>}
        {showsBestMove(move.class) && bestSan && (
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-700">
            <span>
              Best was <span className="font-bold text-ink-900">{figurineSan(bestSan, move.color)}</span>
            </span>
            {bestLine.length > 0 && (
              <button
                type="button"
                onClick={props.onShowLine}
                disabled={previewing}
                className="rounded-md bg-good-500 px-2 py-0.5 text-xs font-extrabold text-ink-950 hover:bg-good-400 disabled:opacity-50"
              >
                {previewing ? 'Playing…' : 'Show'}
              </button>
            )}
          </div>
        )}
        {/* Full bubble width (the eval chip only covers the top, the rows above keep clear of it) and tight lines: two fit the fixed height. */}
        {find && <p className="line-clamp-2 text-xs font-bold leading-[0.9375rem] text-ink-500" title={find.text}>{find.text}</p>}
      </div>
    );
  })();

  return (
    <div className="space-y-3 [overflow-anchor:none]">
      <div className="flex min-h-11 items-center justify-end gap-2">
        {props.keyMoments && (
          <button
            type="button"
            onClick={props.keyMoments.toggle}
            aria-pressed={props.keyMoments.on}
            className={`flex h-9 min-w-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-ember-400 ${props.keyMoments.on ? 'bg-ember-500 text-ink-950' : 'bg-ink-800 text-ink-100 hover:bg-ink-700'}`}
          >
            {Icons.target('h-4 w-4 shrink-0')}
            <span className="truncate" aria-live="polite">
              {props.keyMoments.on ? keyMomentLabel(props.keyMoments.index, props.keyMoments.total) : 'Key moments'}
            </span>
          </button>
        )}
        {filter && (
          <div className="flex min-w-0 items-center gap-1 rounded-full bg-ink-800 py-0.5 pl-2 pr-0.5 text-xs font-bold text-ink-100" role="group" aria-label="Move filter">
            <MoveGlyph cls={filter.cls} size={16} />
            <span className="truncate" aria-live="polite">
              {MOVE_CLASS_META[filter.cls].label} {filter.index > 0 ? filter.index : '–'} of {filter.total}
            </span>
            <button type="button" aria-label="Previous in this filter" onClick={() => props.onFilterStep(-1)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 max-lg:h-9 max-lg:w-9">
              {Icons.chevLeft('h-4 w-4')}
            </button>
            <button type="button" aria-label="Next in this filter" onClick={() => props.onFilterStep(1)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 max-lg:h-9 max-lg:w-9">
              {Icons.chevRight('h-4 w-4')}
            </button>
            <button type="button" aria-label="Clear the filter" onClick={props.onFilterClear} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400 max-lg:h-9 max-lg:w-9">
              {Icons.x('h-4 w-4')}
            </button>
          </div>
        )}
      </div>

      {explorePanel ? (
        // Phones show the variation inside the coach bubble and the lines above the board.
        <div className="max-lg:hidden">{explorePanel}</div>
      ) : (
        <>
          <CoachBubble right={chip} className="[&>div:last-child]:h-[9.25rem] max-lg:hidden">
            <div className={`h-[7.75rem] overflow-hidden ${find ? '-mr-14' : ''}`}>{bubble}</div>
          </CoachBubble>

          <ActionRow a={props.actions} onExplain={props.onExplain} onBest={props.onBest} onRetry={props.onRetry} onNext={props.onNext} className="max-lg:hidden" />

          {props.linesPanel && <div className="max-lg:hidden">{props.linesPanel}</div>}

          {props.line && (
            <div className="max-lg:hidden">
              <LineList line={props.line} onSelect={props.onLineSelect} />
            </div>
          )}
          <div className={props.line ? 'lg:hidden' : ''}>
            <MoveList moves={moves} times={props.times} classified current={ply} onSelect={props.onSelect} />
          </div>
        </>
      )}

      {props.woodSlot}

      <EvalGraph geom={props.geom} count={N + 1} current={ply} dots={props.dots} onSeek={props.onSeek} moves={moves} evals={props.evals} phases={phases} />

      <div className="max-lg:hidden">
        <ReviewNav explore={!!explorePanel} lineMode={!!props.line} ply={props.line ? props.line.current + 1 : ply} count={props.line ? props.line.rows.length : N} playing={props.playing} onFirst={props.onFirst} onBack={props.onBack} onNext={props.onNext} onLast={props.onLast} onTogglePlay={props.onTogglePlay} />
      </div>
    </div>
  );
});
