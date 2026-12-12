import { Link, useNavigate } from 'react-router-dom';
import { Button, Icons, Panel } from '../../shared/ui.tsx';

const STEPS: readonly { to: string; title: string; text: string }[] = [
  { to: '/puzzles', title: 'Miss a puzzle', text: 'It comes back here, spaced out until it sticks.' },
  { to: '/analysis', title: 'Analyse your games', text: 'Your mistakes become puzzles in From my games.' },
  { to: '/puzzles', title: 'Solve 5 puzzles of a theme', text: 'Weak themes picks your weakest.' },
];

/** The Due tab before anything has ever been queued: how this page fills up. */
export function HowItFills() {
  const navigate = useNavigate();
  return (
    <Panel className="animate-rise space-y-3">
      <h2 className="text-lg font-extrabold">How this fills up</h2>
      <ol className="space-y-1">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <Link to={s.to} className="flex items-start gap-3 rounded-xl px-1 py-1.5 hover:bg-white/5">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ember-400/15 font-mono text-xs font-bold text-ember-400">{i + 1}</span>
              <span className="min-w-0 text-sm">
                <span className="block font-bold">{s.title}</span>
                <span className="block text-ink-400">{s.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Button variant="primary" onClick={() => navigate('/puzzles')}>
        {Icons.puzzle('h-4 w-4')} Solve puzzles
      </Button>
    </Panel>
  );
}
