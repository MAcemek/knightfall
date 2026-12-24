import { useNavigate } from 'react-router-dom';
import { Button, Icons, Panel } from '../../shared/ui.tsx';
import { stepText, type Step } from './workout.ts';

/** The one place on the Train hub with a primary button: the first step still to do. */
export function WorkoutCard({ steps }: { steps: (Step & { done: boolean })[] | undefined }) {
  const navigate = useNavigate();
  const next = steps?.findIndex((s) => !s.done) ?? -1;
  return (
    <Panel className="mb-6">
      <h2 className="text-lg font-extrabold">Today&apos;s workout</h2>
      <p className="text-sm text-ink-400">Three short steps, about 10 minutes.</p>
      {/* Three rows of this height are held while the data loads, so nothing below jumps. */}
      <ol className="mt-2 min-h-[15rem] divide-y divide-ink-700/60">
        {steps?.map((s, i) => {
          const t = stepText(s);
          return (
            <li key={s.kind} className="flex min-h-20 items-center gap-3 py-2">
              <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-mono text-sm font-bold ${s.done ? 'bg-good-500 text-ink-950' : 'bg-ink-800 text-ember-400'}`}>
                {s.done ? '✓' : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-bold leading-tight">{t.title}</h3>
                <p className="text-sm text-ink-400">{t.reason}</p>
              </div>
              {s.done ? (
                <span className="shrink-0 text-sm font-semibold text-good-400">Done</span>
              ) : (
                <Button variant={i === next ? 'primary' : 'secondary'} className="min-h-11 shrink-0" onClick={() => navigate(t.to)}>
                  {t.button}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="min-h-5 text-sm font-semibold text-good-400" role="status">
        {steps && next < 0 ? <>{Icons.trophy('mr-1 inline h-4 w-4')} Workout done</> : null}
      </p>
    </Panel>
  );
}
