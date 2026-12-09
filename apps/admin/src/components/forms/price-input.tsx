import { useState } from 'react';
import { parseChf } from '@ecomshop/shared';
import { Input } from '@/components/ui/input';

function toText(rappen: number): string {
  return Number.isNaN(rappen) ? '' : (rappen / 100).toFixed(2);
}

/**
 * A CHF amount field whose value is in rappen. While typing, it shows
 * exactly what was typed; otherwise it shows the current value as "12.90",
 * so outside changes (a reset, say) appear too. Text it can't read becomes
 * NaN, which the schema rejects, and stays on screen so it can be fixed.
 */
export function PriceInput({
  id,
  value,
  invalid,
  onChange,
  onBlur,
}: {
  id: string;
  value: number;
  invalid: boolean;
  onChange: (rappen: number) => void;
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
        placeholder="0.00"
        className="pl-11 text-right tabular-nums"
        value={draft ?? toText(value)}
        aria-invalid={invalid}
        onChange={(event) => {
          setDraft(event.target.value);
          onChange(parseChf(event.target.value) ?? Number.NaN);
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
