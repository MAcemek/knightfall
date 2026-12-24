import { useId, type ReactNode } from 'react';

/**
 * Knightfall's coach: the app icon's knight (the cburnett piece on the board, see THIRD_PARTY_NOTICES.md) in gold,
 * turned to face the speech bubble.
 */
export function KnightMascot({ size = 44, className = '' }: { size?: number; className?: string }) {
  // Two coaches can be mounted at once (phone and desktop, one hidden), so every copy needs its own gradient ids.
  const id = useId();
  const gold = `${id}-gold`;
  const disc = `${id}-disc`;
  const ring = `${id}-ring`;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={gold} gradientUnits="userSpaceOnUse" x1="14" y1="8" x2="26" y2="40">
          <stop offset="0" stopColor="#ffe9b0" />
          <stop offset="0.5" stopColor="var(--color-ember-400)" />
          <stop offset="1" stopColor="var(--color-ember-600)" />
        </linearGradient>
        <radialGradient id={disc} cx="0.5" cy="0.35" r="0.75">
          <stop offset="0" stopColor="var(--color-ink-600)" />
          <stop offset="1" stopColor="var(--color-ink-900)" />
        </radialGradient>
        <clipPath id={ring}>
          <circle cx="24" cy="24" r="22.5" />
        </clipPath>
      </defs>
      <circle cx="24" cy="24" r="23" fill={`url(#${disc})`} />
      <g clipPath={`url(#${ring})`}>
        <g transform="matrix(-1.18 0 0 1.18 50.5 -2.5)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" stroke="var(--color-ink-950)">
          <path fill={`url(#${gold})`} d="M22 10c10.5 1 16.5 8 16 29v8H15v-8c0-9 10-6.5 8-21" />
          <path
            fill={`url(#${gold})`}
            d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"
          />
          <path fill="none" stroke="#fff0c2" strokeOpacity="0.75" strokeWidth="1.3" d="M26.5 12.6c6 2 9 8 9.3 17" />
          <path fill="var(--color-ink-950)" d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5" />
        </g>
      </g>
      <circle cx="24" cy="24" r="22.8" fill="none" stroke="var(--color-ember-400)" strokeWidth="1.8" />
    </svg>
  );
}

/** Mascot + speech bubble. `right` is a small element pinned to the bubble's top-right corner (e.g. an eval chip). */
export function CoachBubble({ children, right, className = '', compact = false }: { children: ReactNode; right?: ReactNode; className?: string; compact?: boolean }) {
  return (
    <div className={`flex items-start ${compact ? 'gap-2.5' : 'gap-3'} ${className}`}>
      <KnightMascot size={compact ? 32 : 44} />
      <div className={`relative min-w-0 flex-1 bg-white text-ink-900 shadow-md ${compact ? 'h-full rounded-xl rounded-tl-sm px-2.5 py-1.5' : 'rounded-2xl rounded-tl-sm px-4 py-3'}`}>
        <span className={`absolute -left-1.5 h-3 w-3 rotate-45 bg-white ${compact ? 'top-2.5' : 'top-3'}`} aria-hidden />
        {right && <div className={`absolute z-10 ${compact ? 'right-1.5 top-1.5' : 'right-2 top-2'}`}>{right}</div>}
        <div className={`relative font-semibold leading-snug ${compact ? 'h-full text-[13px]' : 'text-[15px]'} ${right && !compact ? 'pr-14' : ''}`}>{children}</div>
      </div>
    </div>
  );
}
