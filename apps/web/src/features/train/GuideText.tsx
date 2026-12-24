import type { ThemeGuide } from './themeGuides.ts';

/** What a theme is and how to spot it (session card and guide page). */
export function GuideText({ guide }: { guide: ThemeGuide }) {
  return (
    <div className="space-y-2 text-sm text-ink-200">
      <p>{guide.what}</p>
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-400">How to spot it</div>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {guide.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
