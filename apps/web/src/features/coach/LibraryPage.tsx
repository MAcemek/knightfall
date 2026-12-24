import { useState } from 'react';
import { Panel } from '../../shared/ui.tsx';
import { filterLibrary, goodForNow, LIBRARY_GROUPS, TOPICS, type Topic } from './libraryLogic.ts';
import { toggleLibrary, useLibraryTicks } from './notesStore.ts';
import { useGameSnapshot } from './patternStore.ts';

/** /coach/library: videos, books and tools, with a tick for the ones you have used. */

export function LibraryPage() {
  const ticks = useLibraryTicks();
  const focus = useGameSnapshot()?.focus?.theme ?? null;
  const [topic, setTopic] = useState<Topic | 'all'>('all');
  const shown = filterLibrary(topic);
  // Nothing is suggested before the ticks are read, so a ticked entry never flashes up.
  const good = ticks ? goodForNow(focus, ticks) : [];
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-300">Links open other sites in a new tab. Your ticks stay in this browser.</p>
      {good.length > 0 && (
        <p className="text-sm text-ink-300">
          <span className="font-bold text-ink-100">Good for you now:</span>{' '}
          {good.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ', '}
              <a href={e.url} target="_blank" rel="noreferrer" className="font-semibold text-ember-400 underline-offset-2 hover:underline">
                {e.title}
              </a>
            </span>
          ))}
        </p>
      )}
      <div role="group" aria-label="Topics" className="flex flex-wrap gap-2">
        {TOPICS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === topic}
            onClick={() => setTopic(t.id)}
            className={`min-h-11 rounded-full border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${t.id === topic ? 'border-ember-500 bg-ink-700 text-ember-400' : 'border-ink-700 text-ink-300 hover:bg-ink-800 hover:text-ink-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {LIBRARY_GROUPS.filter((g) => shown.some((e) => e.group === g.id)).map((g) => (
        <Panel key={g.id}>
          <h2 className="mb-2 text-lg font-extrabold">{g.title}</h2>
          <ul className="space-y-2">
            {shown.filter((e) => e.group === g.id).map((e) => {
              const on = ticks?.includes(e.id) ?? false;
              return (
                <li key={e.id} className="flex items-start gap-2 rounded-xl bg-ink-800/70 py-1 pl-1 pr-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={`${e.title}, done`}
                    disabled={ticks === undefined}
                    onClick={() => void toggleLibrary(e.id)}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 font-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${on ? 'border-good-500 bg-good-500 text-ink-950' : 'border-ink-600 text-transparent'}`}
                  >
                    ✓
                  </button>
                  <div className="min-w-0 flex-1 py-2">
                    <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex break-words font-semibold text-ember-400 underline-offset-2 hover:underline max-lg:min-h-11 max-lg:items-center">
                      {e.title}
                    </a>
                    <p className="text-sm text-ink-400">{e.note}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
