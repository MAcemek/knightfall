import type { ReactNode } from 'react';
import { pieceUrl } from '../../shared/Board/index.ts';

/** Coach is Knightfall's own knight, talking in a speech bubble. */
export function CoachBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="flex w-12 shrink-0 flex-col items-center">
        <img src={pieceUrl('wN')} alt="" className="h-11 w-11" />
        <span className="text-xs font-bold text-ink-400">Coach</span>
      </div>
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-ink-800 px-3 py-2 text-sm leading-relaxed text-ink-100" role="status" aria-live="polite">
        {children}
      </div>
    </div>
  );
}
