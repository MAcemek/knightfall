import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { type AnalysedMove, type GameReport, type MoveClass, type PositionEval } from '@knightfall/core';
import type { StoredGame } from '../../../shared/db.ts';
import { MOVE_CLASS_META, MoveGlyph } from '../../../shared/analysis/index.ts';
import { motionOff, motionScale, useSettings } from '../../../shared/settings.ts';
import { Button, Icons } from '../../../shared/ui.tsx';
import { CoachBubble } from './CoachBubble.tsx';
import { EngineLines } from './EngineLines.tsx';
import { barLabel, figurineSan, formatScore, keyMomentLabel, graphTip, moveHasIcon, squarePos, variationTokens, type LinesView, type LineStep } from './reviewExtras.ts';
import type { VariationCoach } from './variationLogic.ts';
import { moveRows, nearestPoint, resultLabel, sliderStep, type GraphGeometry, type MoveRow, type PhaseMark } from './reviewLogic.ts';
import { formatSpent } from './timeLogic.ts';

/** Milliseconds for a decorative transition, honouring the animation setting and reduced motion. */
function useMotionMs(base: number): number {
  useSettings();
  return motionOff() ? 0 : Math.round(base * motionScale());
}

/* ---------------------------------- header ---------------------------------- */

const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com', pgn: '', bot: '' } as const;

/**
 * `onFlip`: phones stepping through the review get one short line (back, names, Lines, Flip) so the board can be as big as
 * the screen. `onBack`: set while stepping through the moves, the link then goes back to this game's summary.
 */
export const ReviewHeader = memo(function ReviewHeader({ game, report, onFlip, onBack, lines, keyMoments }: {
  game: StoredGame;
  report: GameReport | null;
  onFlip?: () => void;
  onBack?: () => void;
  lines?: { on: boolean; toggle: () => void };
  /** Phones: a compact key-moments toggle; while on it shows "2 of 5" in place of the player names. */
  keyMoments?: { on: boolean; index: number; total: number; toggle: () => void };
}) {
  const opening = report?.opening?.name ?? game.opening?.name;
  const date = new Date(game.playedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const linkCls = 'inline-flex shrink-0 items-center gap-1 text-sm font-bold text-ember-400 hover:text-ember-300 focus-visible:outline-2 focus-visible:outline-ember-400';
  return (
    <header className={`mx-auto w-full max-w-6xl ${onFlip ? 'mb-2 lg:mb-4' : 'mb-4'}`}>
      <div className={`flex items-center gap-x-3 gap-y-1 ${onFlip ? 'max-lg:flex-nowrap lg:flex-wrap' : 'flex-wrap'}`}>
        {onBack ? (
          <button type="button" onClick={onBack} className={linkCls} aria-label="Back to the game summary">
            <span aria-hidden>‹</span> Summary
          </button>
        ) : (
          <Link to="/analysis" className={linkCls}>
            <span aria-hidden>‹</span> Game Review
          </Link>
        )}
        <span className={`text-sm font-bold text-ink-100 ${onFlip ? 'max-lg:min-w-0 max-lg:flex-1 max-lg:truncate' : ''} ${keyMoments?.on ? 'max-lg:hidden' : ''}`}>{game.white.name} vs {game.black.name}</span>
        {keyMoments?.on && <span className="min-w-0 flex-1 lg:hidden" aria-hidden />}
        {keyMoments && (
          <button
            type="button"
            onClick={keyMoments.toggle}
            aria-pressed={keyMoments.on}
            aria-label={keyMoments.on ? keyMomentLabel(keyMoments.index, keyMoments.total) : `Key moments mode, ${keyMoments.total} in this game`}
            title="Key moments: Next and Back jump between the best and worst moves"
            className={`-my-2 flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-bold hover:bg-ink-800 lg:hidden ${keyMoments.on ? 'text-ember-400' : 'text-ink-400'}`}
          >
            {Icons.target('h-4 w-4')}
            {keyMoments.on && <span className="font-mono text-xs">{keyMoments.index > 0 ? `${keyMoments.index}/${keyMoments.total}` : `${keyMoments.total}`}</span>}
          </button>
        )}
        {lines && (
          <button
            type="button"
            onClick={lines.toggle}
            aria-pressed={lines.on}
            aria-label="Show engine lines above the board"
            className={`-my-2 flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-bold hover:bg-ink-800 lg:hidden ${lines.on ? 'text-ember-400' : 'text-ink-400'}`}
          >
            <span aria-hidden className={`h-2 w-2 rounded-full ${lines.on ? 'bg-ember-400' : 'border border-ink-500'}`} />
            Lines
          </button>
        )}
        {onFlip && (
          <button type="button" onClick={onFlip} className="-my-2 flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-bold text-ink-200 hover:bg-ink-800 lg:hidden" aria-label="Flip board">
            {Icons.flip('h-4 w-4')} Flip
          </button>
        )}
        <span className={`text-xs text-ink-400 ${onFlip ? 'max-lg:hidden' : ''}`}>
          {resultLabel(game.result)}
          {opening ? ` · ${opening}` : ''} · {date}
          {game.speed ? ` · ${game.speed}` : ''}
        </span>
        {game.url && (
          <a href={game.url} target="_blank" rel="noreferrer" className={`text-xs text-ink-400 underline hover:text-ink-200 ${onFlip ? 'max-lg:hidden' : ''}`}>
            View on {SITE_NAME[game.source] || 'site'}
          </a>
        )}
      </div>
    </header>
  );
});

export function ProgressBar({ done, total, engineLabel, depth, onCancel }: { done: number; total: number; engineLabel: string; depth: number; onCancel: () => void }) {
  const pct = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <div className="mx-auto mb-4 w-full max-w-6xl rounded-xl border border-ink-700/60 bg-ink-850 px-4 py-3">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-ink-200">
          Analysing with {engineLabel} · depth {depth}
          <span className="ml-2 font-mono text-xs text-ink-400">{done}/{total}</span>
        </span>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-label="Analysing the game" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-ember-500 transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* --------------------------------- eval bar --------------------------------- */

/** `slim`: a thin bar without the number on phones (the coach bubble shows the number there). */
export const EvalBar = memo(function EvalBar({ fraction, e, orientation, slim }: { fraction: number; e: PositionEval | undefined; orientation: 'white' | 'black'; slim?: boolean }) {
  const ms = useMotionMs(320);
  const whiteBottom = orientation === 'white';
  const whiteAhead = fraction >= 0.5;
  // The label sits at the leading side's end of the bar.
  const labelAtBottom = whiteBottom === whiteAhead;
  const label = barLabel(e?.score, e?.terminal);
  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-ink-700 shadow-inner ${slim ? 'w-2.5 max-lg:rounded-none lg:w-7 lg:rounded-md' : 'w-6 rounded-md sm:w-7'}`}
      role="img"
      aria-label={`Evaluation ${formatScore(e?.score, e?.terminal)}`}
    >
      <div
        className="absolute inset-x-0 bg-ink-100"
        style={{ height: `${fraction * 100}%`, [whiteBottom ? 'bottom' : 'top']: 0, transition: `height ${ms}ms cubic-bezier(0.2,0.8,0.2,1)` }}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-ember-500/60" />
      {label && (
        <span className={`absolute inset-x-0 text-center font-mono text-[10px] font-bold ${slim ? 'max-lg:hidden' : ''} ${labelAtBottom ? 'bottom-1' : 'top-1'} ${whiteAhead ? 'text-ink-900' : 'text-ink-100'}`}>
          {label}
        </span>
      )}
    </div>
  );
});

/* -------------------------------- eval graph -------------------------------- */

export const GRAPH_W = 600;
export const GRAPH_H = 140;
const GRAPH_PAD = 4;

export interface GraphDot {
  key: number;
  x: number;
  y: number;
  color: string;
}

export const EvalGraph = memo(function EvalGraph({ geom, count, current, dots, onSeek, moves, evals, classified = true, phases }: {
  geom: GraphGeometry;
  /** Number of positions (moves + 1). */
  count: number;
  /** Shown position, or null for no cursor (summary). */
  current: number | null;
  dots: GraphDot[];
  onSeek: (index: number) => void;
  /** For the mouse tooltip. */
  moves: readonly AnalysedMove[];
  evals: readonly (PositionEval | undefined)[];
  /** False while the moves have no class yet. */
  classified?: boolean;
  phases?: PhaseMark[];
}) {
  const ref = useRef<SVGSVGElement>(null);
  const last = useRef(-1);
  const [hover, setHover] = useState<number | null>(null);
  const indexAt = useCallback(
    (e: ReactPointerEvent) => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return null;
      return nearestPoint(geom.points, ((e.clientX - rect.left) / rect.width) * GRAPH_W);
    },
    [geom],
  );
  const seek = useCallback(
    (e: ReactPointerEvent) => {
      const i = indexAt(e);
      if (i !== null && i !== last.current) {
        last.current = i;
        onSeek(i);
      }
    },
    [indexAt, onSeek],
  );
  const curX = current === null ? null : GRAPH_PAD + (count <= 1 ? (GRAPH_W - GRAPH_PAD * 2) / 2 : (current / (count - 1)) * (GRAPH_W - GRAPH_PAD * 2));
  const hoverPoint = hover === null ? null : geom.points[hover];
  const tip = hoverPoint ? graphTip(hoverPoint.index, moves, evals, classified) : null;
  const percent = (x: number) => (x / GRAPH_W) * 100;
  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
        className="block w-full cursor-pointer touch-none select-none rounded-xl bg-ink-950 focus-visible:outline-2 focus-visible:outline-ember-400"
        role="slider"
        tabIndex={0}
        aria-label="Evaluation graph"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, count - 1)}
        aria-valuenow={current ?? 0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = -1;
          seek(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') setHover(indexAt(e));
          if (e.buttons) seek(e);
        }}
        onPointerLeave={() => setHover(null)}
        // A click must not take focus: the page's arrow keys keep working as before.
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          const next = sliderStep(e.key, current, count);
          if (next === null) return;
          // The page's own arrow hotkeys listen on the window: stopping here avoids a second step.
          e.preventDefault();
          e.stopPropagation();
          if (next !== current) onSeek(next);
        }}
      >
        {geom.area && <path d={geom.area} fill="var(--color-ink-200)" />}
        <line x1={0} x2={GRAPH_W} y1={geom.midY} y2={geom.midY} stroke="var(--color-ink-500)" strokeOpacity={0.7} />
        {geom.line && <path d={geom.line} fill="none" stroke="var(--color-ink-50)" strokeWidth={1.5} strokeLinejoin="round" />}
        {phases?.map((m) => <line key={m.x} x1={m.x} x2={m.x} y1={0} y2={GRAPH_H} stroke="var(--color-ink-400)" strokeWidth={1} />)}
        {hoverPoint && <line x1={hoverPoint.x} x2={hoverPoint.x} y1={0} y2={GRAPH_H} stroke="var(--color-ember-300)" strokeWidth={1} />}
        {dots.map((d) => <circle key={d.key} cx={d.x} cy={d.y} r={4.5} fill={d.color} stroke="var(--color-ink-950)" strokeWidth={1.5} />)}
        {curX !== null && <line x1={curX} x2={curX} y1={0} y2={GRAPH_H} stroke="var(--color-ember-400)" strokeWidth={2} />}
      </svg>
      {phases?.map((m) =>
        m.label ? (
          <span key={m.label} className="pointer-events-none absolute top-0.5 ml-px rounded bg-ink-950/80 px-0.5 text-[10px] font-semibold leading-3 text-ink-200" style={{ left: `${percent(m.x)}%` }} aria-hidden>
            {m.label}
          </span>
        ) : null,
      )}
      {hoverPoint && tip && (
        // Shifting by its own share of the width keeps the tooltip inside the graph at both ends.
        <div
          className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-ink-100 shadow-lg"
          style={{ left: `${percent(hoverPoint.x)}%`, transform: `translateX(-${percent(hoverPoint.x)}%)` }}
          aria-hidden
        >
          <span className="font-bold">{tip.move}</span> <span className="font-mono">{tip.score}</span>
          {tip.cls && <span className="block text-ink-300">{MOVE_CLASS_META[tip.cls].label}</span>}
        </div>
      )}
    </div>
  );
});

/* -------------------------------- move list -------------------------------- */

const MoveCell = memo(function MoveCell({ m, time, active, classified, onSelect }: { m: AnalysedMove | null; time: number | null; active: boolean; classified: boolean; onSelect: (index: number) => void }) {
  if (!m) return <span />;
  const marked = classified && moveHasIcon(m.class);
  const spent = time === null ? null : formatSpent(time);
  return (
    <button
      type="button"
      data-active={active ? 'true' : undefined}
      onClick={() => onSelect(m.ply + 1)}
      aria-label={`${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}${classified ? `, ${MOVE_CLASS_META[m.class].label}` : ''}${spent ? `, took ${spent}` : ''}`}
      className={`@container flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-left text-sm font-bold transition-colors ${active ? 'bg-ink-600 ring-1 ring-ink-400/60' : 'hover:bg-ink-800'} ${marked ? MOVE_CLASS_META[m.class].text : 'text-ink-100'}`}
    >
      {marked && <MoveGlyph cls={m.class} size={16} />}
      <span className="truncate">{figurineSan(m.san, m.color)}</span>
      {spent && <span className="ml-auto hidden shrink-0 font-mono text-[11px] font-medium text-ink-400 @[6.5rem]:inline">{spent}</span>}
    </button>
  );
});

export const MoveList = memo(function MoveList({ moves, times = [], classified, current, onSelect }: { moves: readonly AnalysedMove[]; times?: readonly (number | null)[]; classified: boolean; current: number; onSelect: (index: number) => void }) {
  const rows: MoveRow[] = useMemo(() => moveRows(moves), [moves]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll only the list itself. scrollIntoView() would also scroll the window, which makes the
    // Next button (and everything else on the page) jump on every step.
    const c = box.current;
    const el = c?.querySelector<HTMLElement>('[data-active="true"]');
    if (!c || !el) return;
    const cr = c.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.top < cr.top) c.scrollTop += er.top - cr.top - 4;
    else if (er.bottom > cr.bottom) c.scrollTop += er.bottom - cr.bottom + 4;
  }, [current]);
  if (!rows.length) return <p className="py-3 text-center text-sm text-ink-400">No moves.</p>;
  return (
    <div ref={box} className="h-40 overflow-y-auto overscroll-contain pr-1 [overflow-anchor:none] lg:h-50" role="list" aria-label="Moves">
      {rows.map((r) => (
        <div key={`${r.moveNumber}-${r.white?.ply ?? r.black?.ply}`} role="listitem" className="grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1">
          <span className="text-right font-mono text-xs text-ink-400">{r.moveNumber}.</span>
          <MoveCell m={r.white} time={r.white ? (times[r.white.ply] ?? null) : null} active={r.white?.ply === current - 1} classified={classified} onSelect={onSelect} />
          <MoveCell m={r.black} time={r.black ? (times[r.black.ply] ?? null) : null} active={r.black?.ply === current - 1} classified={classified} onSelect={onSelect} />
        </div>
      ))}
    </div>
  );
});

/* ------------------------------- exploration ------------------------------- */

/** The mark before a variation move, for the same classes as in the move list. */
export function TokenGlyph({ move }: { move: AnalysedMove | null | undefined }) {
  if (!move || !moveHasIcon(move.class)) return null;
  return <MoveGlyph cls={move.class} size={14} title={MOVE_CLASS_META[move.class].label} className="mr-1 inline-block align-[-2px]" />;
}

/** The coach on a variation move, the same size and shape as on a game move. */
function VariationBubble({ coach, onShowBest }: { coach: VariationCoach; onShowBest: () => void }) {
  const { move, headline, tip, best, evalAfter } = coach;
  const score = formatScore(evalAfter?.score, evalAfter?.terminal);
  const chip = move ? (
    <span className="rounded-md bg-ink-900 px-2 py-0.5 font-mono text-xs font-bold text-ink-100" aria-label={`Evaluation ${score}`}>
      {score}
    </span>
  ) : undefined;
  return (
    <CoachBubble right={chip} className="[&>div:last-child]:h-[9.25rem]">
      <div className="h-[7.75rem] space-y-1.5 overflow-hidden">
        <div className="flex items-center gap-2">
          {move && <MoveGlyph cls={move.class} size={22} title={MOVE_CLASS_META[move.class].label} />}
          <span aria-live="polite">{headline ?? 'Play a move to see how it compares.'}</span>
        </div>
        {tip && <p className="line-clamp-2 text-sm font-medium text-ink-700" title={tip}>{tip}</p>}
        {move && best && (
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-700">
            <span>
              Best was <span className="font-bold text-ink-900">{figurineSan(best, move.color)}</span>
            </span>
            <button type="button" onClick={onShowBest} className="rounded-md bg-good-500 px-2 py-0.5 text-xs font-extrabold text-ink-950 hover:bg-good-400">
              Show
            </button>
          </div>
        )}
      </div>
    </CoachBubble>
  );
}

export function ExplorePanel({ fen, view, sans, startFen, cursor, onCursor, onBack, onPlayLine, depth, coach, labels, onShowBest }: {
  coach: VariationCoach;
  /** Labels of the variation moves; null while unchecked. */
  labels: readonly (AnalysedMove | null)[];
  onShowBest: () => void;
  fen: string;
  view: LinesView;
  sans: string[];
  /** Position the variation starts from (for the move numbers). */
  startFen: string;
  cursor: number;
  onCursor: (c: number) => void;
  onBack: () => void;
  onPlayLine: (steps: LineStep[], index: number) => void;
  depth: number | null;
}) {
  const tokens = variationTokens(startFen, sans);
  return (
    <div className="space-y-3">
      <VariationBubble coach={coach} onShowBest={onShowBest} />
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full bg-violet-400/15 px-2.5 py-1 text-xs font-extrabold text-violet-400">Variation</span>
        <Button size="sm" variant="primary" onClick={onBack}>Back to game</Button>
      </div>
      <div className="flex flex-wrap gap-1 font-mono text-sm">
        {tokens.map((t, i) => (
          <button key={i} type="button" onClick={() => onCursor(i + 1)} className={`rounded px-1.5 py-0.5 ${cursor === i + 1 ? 'bg-violet-400/20 text-violet-400' : 'text-ink-200 hover:bg-ink-800'}`}>
            {t.prefix && <span className="mr-1 text-ink-400">{t.prefix}</span>}
            <TokenGlyph move={labels[i]} />
            {t.san}
          </button>
        ))}
      </div>
      <div className="space-y-1.5" aria-live="off">
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-400">Engine {depth !== null ? `· depth ${depth}` : '· thinking…'}</div>
        <EngineLines fen={fen} view={view} rows={3} onPlay={onPlayLine} />
      </div>
    </div>
  );
}

/* ------------------------------ board badge ------------------------------ */

/** A move-class badge in the top-right corner of a square. Render as a child of <Board>. */
export const MoveBadge = memo(function MoveBadge({ square, orientation, cls }: { square: string; orientation: 'white' | 'black'; cls: MoveClass }) {
  const { col, row } = squarePos(square, orientation);
  return (
    <div className="pointer-events-none absolute z-[45] h-[12.5%] w-[12.5%]" style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}>
      <MoveGlyph cls={cls} size={100} className="absolute right-[2%] top-[2%] !h-[42%] !w-[42%] drop-shadow-md" />
    </div>
  );
});
