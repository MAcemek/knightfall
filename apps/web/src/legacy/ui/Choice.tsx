/** A row of buttons where exactly one is on. Wraps, so it fits a 320 pixel screen. */
export function Choice<T extends string>({ label, options, value, onChange, cols }: {
  label: string;
  options: readonly { id: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  cols: string;
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 ${cols}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          aria-disabled={o.disabled || undefined}
          onClick={() => {
            if (!o.disabled) onChange(o.id);
          }}
          className={`min-h-11 rounded-xl px-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 ${o.disabled ? 'cursor-not-allowed bg-ink-900 text-ink-600 opacity-50' : o.id === value ? 'bg-ink-700 text-ember-400 shadow' : 'bg-ink-900 text-ink-400 hover:text-ink-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
