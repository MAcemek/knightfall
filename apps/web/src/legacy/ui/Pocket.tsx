import { pieceUrl } from '../../shared/Board/pieces.ts';
import type { PieceCode } from '../../shared/Board/pieces.ts';
import type { Color, Pocket as PocketCounts, PocketRole } from '../rules/index.ts';

const ORDER: readonly PocketRole[] = ['p', 'n', 'b', 'r', 'q'];
const NAMES: Record<PocketRole, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/**
 * The pieces one side holds in crazyhouse. Tap a kind to pick it up, then tap a highlighted square. The tiles take the
 * board's light-square colour, so black pieces stand out as well as they do on the board.
 */
export function Pocket({ color, pocket, selected, onSelect, interactive, upsideDown }: {
  color: Color;
  pocket: PocketCounts;
  selected: PocketRole | null;
  onSelect: (role: PocketRole | null) => void;
  interactive: boolean;
  upsideDown?: boolean;
}) {
  return (
    <div role="group" aria-label={`${color === 'w' ? 'White' : 'Black'} pocket`} className={`grid grid-cols-5 gap-1.5 ${upsideDown ? 'rotate-180' : ''}`}>
      {ORDER.map((role) => {
        const n = pocket[role];
        const on = selected === role;
        return (
          <button
            key={role}
            type="button"
            aria-label={`Drop a ${NAMES[role]} (${n})`}
            aria-pressed={on}
            disabled={!interactive || n === 0}
            onClick={() => onSelect(on ? null : role)}
            className={`relative flex min-h-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 bg-[var(--color-sq-light)] ${on ? 'ring-[3px] ring-ember-400' : ''} ${n === 0 ? 'opacity-35' : ''}`}
          >
            <img src={pieceUrl(`${color}${role.toUpperCase()}` as PieceCode)} alt="" draggable={false} className="h-9 w-9" />
            {n > 0 && (
              <span className="absolute bottom-0.5 right-1 rounded-full bg-ink-900 px-1.5 font-mono text-xs font-bold tabular-nums text-ink-100">{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const DROP_TINT = 'rgba(251, 146, 60, 0.35)';

/** Board tints for the squares a picked-up pocket piece may be dropped on. */
export function dropTints(squares: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of squares) out[s] = DROP_TINT;
  return out;
}
