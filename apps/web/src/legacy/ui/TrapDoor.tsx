import { useCallback, useState } from 'react';
import { pieceUrl } from '../../shared/Board/pieces.ts';
import type { PieceCode } from '../../shared/Board/pieces.ts';
import { isLightSquare, squareToXY } from '../../shared/Board/pieces.ts';
import { motionOff, motionScale } from '../../shared/settings.ts';
import { countdownText, RING_SQUARES, type TrapDoorState } from '../game/trapDoorLogic.ts';
import type { Color, Piece } from '../rules/index.ts';

/** Where pawns promote once the ring is gone. */
export const TRAP_PROMOTION_RANKS = { w: '7', b: '2' } as const;

/** One line saying how long the outer ring has left. */
export function TrapCountdown({ state, className = '' }: { state: TrapDoorState; className?: string }) {
  const tone = state.soon
    ? 'border-bad-500/60 bg-bad-500/15 text-bad-400'
    : state.dropped
      ? 'border-ink-700 bg-ink-900 text-ink-200'
      : 'border-ink-700/60 bg-ink-850 text-ink-200';
  return (
    <div role="status" aria-label="Trap doors" className={`rounded-xl border px-3 py-1.5 text-center text-sm font-bold ${tone} ${className}`}>
      {countdownText(state)}
    </div>
  );
}

const FALL_MS = 750;

/**
 * The ring going down: its squares and the pieces that stood on them shrink into the pit the board has already
 * drawn. Shown over the board for the move that opened the doors, and not at all when motion is off.
 */
export function TrapFall({ pieces, orientation, upsideDown }: {
  pieces: { square: string; piece: Piece }[] | null;
  orientation: 'white' | 'black';
  upsideDown?: Color | 'all';
}) {
  const [done, setDone] = useState(() => !pieces || motionOff());
  const fall = useCallback((el: HTMLDivElement | null) => {
    if (!el?.animate) return;
    const delay = Number(el.dataset.delay);
    el.animate(
      [
        { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'translateY(8%) scale(1) rotate(0deg)', opacity: 1, offset: 0.15 },
        { transform: 'translateY(45%) scale(0.1) rotate(35deg)', opacity: 0 },
      ],
      { duration: FALL_MS * motionScale(), delay, easing: 'ease-in', fill: 'both' },
    ).onfinish = () => {
      // The last tile to start is the last to finish.
      if (delay === MAX_DELAY) setDone(true);
    };
  }, []);
  if (done || !pieces) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[25] motion-reduce:hidden" aria-hidden>
      {RING_SQUARES.map((sq, i) => {
        const { col, row } = squareToXY(sq, orientation);
        const p = pieces.find((x) => x.square === sq)?.piece;
        return (
          <div key={sq} className="absolute h-[12.5%] w-[12.5%]" style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}>
            <div
              ref={fall}
              data-delay={delayOf(i)}
              className="h-full w-full"
              style={{ background: isLightSquare(sq) ? 'var(--color-sq-light)' : 'var(--color-sq-dark)' }}
            >
              {p && (
                <img
                  src={pieceUrl(`${p.color}${p.role.toUpperCase()}` as PieceCode)}
                  alt=""
                  draggable={false}
                  className={`h-full w-full ${upsideDown === 'all' || upsideDown === p.color ? 'rotate-180' : ''}`}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A small stagger so the ring crumbles and does not blink out. */
const delayOf = (i: number) => (i % 7) * 30;
const MAX_DELAY = delayOf(6);
