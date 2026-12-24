import { Link } from 'react-router-dom';
import { Pill } from '../../shared/ui.tsx';

const LINK =
  'inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400';

/** The Trap Door variant, with a way into both kinds of game. */
export function TrapDoorCard({ title, isNew = false }: { title: string; isNew?: boolean }) {
  return (
    <section aria-label="Trap Door" className="rounded-2xl border border-ink-700 bg-ink-800 p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-extrabold">{title}</h2>
        {isNew && <Pill className="text-ember-400">New</Pill>}
      </div>
      <p className="mt-0.5 text-sm text-ink-400">After Black's 12th move the edge of the board drops away, with every piece on it.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to="/legacy/computer?variant=trapDoor" className={`${LINK} bg-ember-500 text-ink-950 hover:bg-ember-400`}>
          Play the computer
        </Link>
        <Link to="/legacy/otb?variant=trapDoor" className={`${LINK} bg-ink-900 text-ink-200 hover:text-ink-100`}>
          Play a friend
        </Link>
      </div>
    </section>
  );
}
