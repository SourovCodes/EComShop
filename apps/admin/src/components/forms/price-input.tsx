import { useState } from 'react';
import { parseChf } from '@ecomshop/shared';
import { Input } from '@/components/ui/input';

/** Shows rappen as CHF text ("12.90"); unreadable text becomes NaN, which the schema rejects. */
function toText(rappen: number): string {
  return Number.isNaN(rappen) ? '' : (rappen / 100).toFixed(2);
}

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
  const [text, setText] = useState(() => toText(value));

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
        value={text}
        aria-invalid={invalid}
        onChange={(event) => {
          setText(event.target.value);
          onChange(parseChf(event.target.value) ?? Number.NaN);
        }}
        onBlur={() => {
          const rappen = parseChf(text);
          if (rappen !== null) setText(toText(rappen));
          onBlur();
        }}
      />
    </div>
  );
}
