import type { Lesson } from './lessons/types.ts';

/** Who the opening suits, and what each side is trying to do. */
export function Plans({ lesson }: { lesson: Lesson }) {
  return (
    <div className="mt-3">
      <p className="text-sm text-ink-400">Good for you if {lesson.goodFor}</p>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">
        {(['white', 'black'] as const).map((k) => (
          <div key={k}>
            <dt className="text-sm font-extrabold">{k === 'white' ? "White's plan" : "Black's plan"}</dt>
            <dd>
              <ul className="list-disc pl-5 text-sm text-ink-300">
                {lesson[k].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
