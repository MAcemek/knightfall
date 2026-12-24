import { useEffect, useMemo, useRef } from 'react';
import { moveRows } from './playLogic.ts';

/**
 * The moves of a game in rows of "1. e4 e5", kept scrolled to the newest move. Used by bot games and over-the-board games.
 * Only the list itself scrolls: scrollIntoView() would also scroll the page, and on a phone, where the list sits below
 * the board, every move would push the board up.
 */
export function MoveList({ moves }: { moves: readonly { san: string }[] }) {
  const rows = useMemo(() => moveRows(moves), [moves]);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = list.current;
    if (ol) ol.scrollTop = ol.scrollHeight;
  }, [moves.length]);
  if (!rows.length) return <p className="text-sm text-ink-400">No moves yet.</p>;
  return (
    <ol ref={list} className="max-h-56 overflow-y-auto font-mono text-sm tabular-nums" aria-label="Moves">
      {rows.map((r) => (
        <li key={r.n} className="grid grid-cols-[2.5rem_1fr_1fr] gap-1 py-0.5">
          <span className="text-ink-400">{r.n}.</span>
          <span>{r.w}</span>
          <span>{r.b ?? ''}</span>
        </li>
      ))}
    </ol>
  );
}
