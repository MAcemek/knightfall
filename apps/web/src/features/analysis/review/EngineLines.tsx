import { memo, useMemo } from 'react';
import { engineLineRows, type EngineLineRow, type LineStep, type LinesView } from './reviewExtras.ts';

/** Every move of an engine line is a button: tapping it plays the line on the board up to and including that move. */
const Row = memo(function Row({ row, onPlay }: { row: EngineLineRow; onPlay: (steps: LineStep[], index: number) => void }) {
  return (
    <div className="flex h-7 items-center gap-1 overflow-hidden whitespace-nowrap rounded-lg bg-ink-800/70 px-1 font-mono text-[13px]">
      <button
        type="button"
        onClick={() => onPlay(row.steps, 0)}
        aria-label={`Evaluation ${row.chip}, play the first move`}
        className={`h-6 min-w-11 shrink-0 rounded px-1 text-center font-bold leading-6 ${row.tone === 'white' ? 'bg-ink-100 text-ink-900' : 'bg-ink-950 text-ink-100'}`}
      >
        {row.chip}
      </button>
      <span className="flex min-w-0 flex-nowrap items-center">
        {row.tokens.map((t, i) => (
          <span key={i} className="inline-flex shrink-0 items-center">
            {t.prefix && <span className="ml-1 text-ink-500">{t.prefix}</span>}
            <button
              type="button"
              onClick={() => onPlay(row.steps, i)}
              aria-label={`Play ${t.prefix ? `${t.prefix} ` : ''}${row.steps[i].san} on the board`}
              className="h-6 rounded px-1 font-bold leading-6 text-ink-100 hover:bg-ink-700 focus-visible:outline-2 focus-visible:outline-ember-400"
            >
              {t.san}
            </button>
          </span>
        ))}
      </span>
    </div>
  );
});

/**
 * The engine's best lines for a position, Lichess style: an eval chip (White's view) and the moves with their numbers.
 * Every row is one line high (28px) and never wraps, so a long line is cut at the edge. `rows`: how many lines to show.
 * `view` decides what shows; hidden / empty keep an empty box of the same height when `reserve` is set.
 */
export const EngineLines = memo(function EngineLines({ fen, view, rows, reserve = false, onPlay }: {
  fen: string;
  view: LinesView;
  rows: number;
  reserve?: boolean;
  onPlay: (steps: LineStep[], index: number) => void;
}) {
  const e = view.kind === 'rows' ? view.e : null;
  const list = useMemo(() => (e ? engineLineRows(fen, e.lines, rows, 8) : []), [fen, e, rows]);
  // The box keeps its height (28px a row plus 2px gaps) whatever it shows, so nothing below it moves.
  const height = rows * 28 + (rows - 1) * 2;
  if (view.kind === 'hidden' || view.kind === 'empty' || (view.kind === 'rows' && list.length === 0)) {
    if (!reserve) return null;
    return (
      <div style={{ height }} className="flex items-center px-1 text-xs text-ink-500" aria-live="off">
        {view.kind === 'hidden' ? (view.reason === 'retry' ? 'Engine lines are hidden while you retry.' : 'Engine lines return when the line is closed.') : ''}
      </div>
    );
  }
  if (view.kind === 'thinking') {
    return (
      <div className="space-y-0.5" style={{ height }} aria-live="off">
        <div className={`flex items-center rounded-lg bg-ink-800/70 px-2 font-mono text-ink-400 h-7 animate-pulse text-[13px]`}>Engine thinking…</div>
      </div>
    );
  }
  return (
    <div className="space-y-0.5" style={{ height }} aria-label="Engine lines" aria-live="off">
      {list.map((r, i) => (
        <Row key={i} row={r} onPlay={onPlay} />
      ))}
    </div>
  );
});
