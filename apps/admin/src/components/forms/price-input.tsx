import { useState } from 'react';
import { parseChf } from '@ecomshop/shared';
import { Input } from '@/components/ui/input';

function toText(rappen: number | null): string {
  return rappen === null || Number.isNaN(rappen)
    ? ''
    : (rappen / 100).toFixed(2);
}

/**
 * A CHF amount field whose value is in rappen. While typing, it shows
 * exactly what was typed; otherwise it shows the current value as "12.90",
 * so outside changes (a reset, say) appear too. An empty field is null (no
 * price set). Text it can't read becomes NaN, which the schema rejects, and
 * stays on screen so it can be fixed.
 */
export function PriceInput({
  id,
  value,
  invalid,
  onChange,
  onBlur,
}: {
  id: string;
  value: number | null;
  invalid: boolean;
  onChange: (rappen: number | null) => void;
  onBlur: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
        CHF
      </span>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="Not set"
        className="pl-11 text-right tabular-nums"
        value={draft ?? toText(value)}
        aria-invalid={invalid}
        onChange={(event) => {
          setDraft(event.target.value);
          const text = event.target.value;
          onChange(text.trim() === '' ? null : (parseChf(text) ?? Number.NaN));
        }}
        onBlur={() => {
          // Readable text is shown tidied from the value; unreadable text stays.
          if (draft === null || parseChf(draft) !== null) setDraft(null);
          onBlur();
        }}
      />
    </div>
  );
}
