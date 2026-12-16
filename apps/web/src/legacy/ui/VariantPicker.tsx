import { VARIANTS } from '../rules/index.ts';
import type { VariantKey } from '../rules/index.ts';
import { Choice } from './Choice.tsx';

/** The nine variants as a grid, with the picked variant's rule under it. A disabled variant shows its reason when picked is impossible. */
export function VariantPicker({ value, onChange, disabled }: {
  value: VariantKey;
  onChange: (v: VariantKey) => void;
  disabled?: Partial<Record<VariantKey, string>>;
}) {
  const options = VARIANTS.map((v) => ({ id: v.key, label: v.name, disabled: !!disabled?.[v.key] }));
  const reasons = VARIANTS.filter((v) => disabled?.[v.key]).map((v) => disabled?.[v.key] ?? '');
  const rule = VARIANTS.find((v) => v.key === value)?.rule ?? '';
  return (
    <div>
      <Choice label="Variant" cols="grid-cols-3" options={options} value={value} onChange={onChange} />
      {reasons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-ink-500">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-500">{rule}</p>
    </div>
  );
}
