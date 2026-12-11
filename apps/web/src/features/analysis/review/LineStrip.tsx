import { memo, useRef } from 'react';
import { formatScore, scoreTone } from './reviewExtras.ts';
import { HIDE_SCROLLBAR, useRowScroll } from './rowScroll.ts';
import type { LineView } from './ReviewView.tsx';

/**
 * Phones: while an Explain / Best line is open the engine-lines strip shows that line instead: its evaluation chip and
 * the moves in one row, each tappable to jump to that step, the current one lit. Same height as the engine lines (two rows).
 */
export const LineStrip = memo(function LineStrip({ line, onSelect }: { line: LineView; onSelect: (index: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useRowScroll(row, '[aria-current="step"]', [line.current, line.rows.length]);
  const chip = formatScore(line.score, line.terminal);
  return (
    <div className="h-[3.625rem]" aria-label={line.kind === 'best' ? 'Best line' : 'Opponent line'}>
      <div className="flex h-7 items-center gap-1 overflow-hidden rounded-lg bg-ink-800/70 px-1 font-mono text-[13px]">
        <span
          className={`h-6 min-w-11 shrink-0 rounded px-1 text-center font-bold leading-6 ${scoreTone(line.score) === 'white' ? 'bg-ink-100 text-ink-900' : 'bg-ink-950 text-ink-100'}`}
          aria-label={`Line evaluation ${chip}`}
        >
          {chip}
        </span>
        <div ref={row} className={`flex min-w-0 flex-1 flex-nowrap items-center overflow-x-auto overscroll-contain ${HIDE_SCROLLBAR}`} role="group" aria-label="Line moves">
          {line.tokens.map((t, i) => (
            <span key={i} className="inline-flex shrink-0 items-center">
              {t.prefix && <span className="ml-1 text-ink-500">{t.prefix}</span>}
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-current={i === line.current ? 'step' : undefined}
                aria-label={`Step ${i + 1}: ${line.rows[i]?.label ?? t.san}`}
                className={`h-6 rounded px-1 font-bold leading-6 focus-visible:outline-2 focus-visible:outline-ember-400 ${i === line.current ? 'bg-ink-600 text-ink-100 ring-1 ring-ember-400' : 'text-ink-100 hover:bg-ink-700'}`}
              >
                {t.san}
              </button>
            </span>
          ))}
        </div>
      </div>
      <p className="mt-1 px-1 text-xs text-ink-500">Tap a move to jump to it.</p>
    </div>
  );
});
