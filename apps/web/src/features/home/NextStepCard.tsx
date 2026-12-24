import { Link } from 'react-router-dom';
import type { NextStep } from './homeLogic.ts';

const BOX = 'mb-4 rounded-3xl border border-ember-500/40 bg-gradient-to-br from-ember-500/15 to-ink-900 p-5 sm:p-7';

/** The one big "do this next" card. While the step is unknown it only holds the space. */
export function NextStepCard({ step }: { step: NextStep | null }) {
  if (!step) return <div aria-hidden className={`${BOX} min-h-48`} />;
  return (
    <section className={`${BOX} animate-rise`} data-testid="next-step" aria-label="Next step">
      <p className="text-sm font-bold uppercase tracking-[0.2em] text-ember-400">Next up</p>
      <h1 className="mt-1 break-words text-2xl font-black tracking-tight sm:text-3xl">{step.title}</h1>
      <p className="mt-1 text-sm text-ink-300">{step.sub}</p>
      <Link
        to={step.to}
        className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-ember-500 px-6 py-3 font-bold text-ink-950 shadow-[0_4px_0_0_var(--color-ember-600)] transition hover:bg-ember-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 sm:inline-flex"
      >
        {step.button}
      </Link>
    </section>
  );
}
