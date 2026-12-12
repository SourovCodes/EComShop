import { escapeKeepsChoices } from '@/components/forms/combobox-escape';
import type { Manufacturer } from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { manufacturersQuery } from '@/lib/manufacturers';

/** A choice: a manufacturer, or an extra one such as "No manufacturer". */
type Choice = { id: string; name: string; note?: string };

/**
 * Picks a manufacturer, searched by name; empty (×) for none. `extra`
 * choices come first (the products list's "No manufacturer"). A value no
 * longer in the list (deleted by a Kontor sync) shows as such until
 * changed. Never holds the page up: it shows "Loading…" meanwhile.
 */
export function ManufacturerPicker({
  id,
  value,
  onChange,
  onBlur,
  placeholder,
  extra = [],
  className,
  ariaLabel,
}: {
  id?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  onBlur?: () => void;
  placeholder: string;
  extra?: Choice[];
  className?: string;
  ariaLabel?: string;
}) {
  const query = useQuery(manufacturersQuery());
  const known: Choice[] = (query.data ?? []).map((each: Manufacturer) => ({
    id: each.id,
    name: each.name,
    note: each.inKontor ? undefined : 'not in Kontor',
  }));
  const all = [...extra, ...known];
  const selected =
    value === null
      ? null
      : (all.find((each) => each.id === value) ??
        (query.data
          ? { id: value, name: 'Unknown manufacturer', note: 'deleted' }
          : { id: value, name: 'Loading…' }));
  const choices =
    selected && !all.includes(selected) ? [selected, ...all] : all;

  return (
    <Combobox
      autoHighlight
      items={choices}
      value={selected}
      itemToStringLabel={(each: Choice) => each.name}
      isItemEqualToValue={(a: Choice, b: Choice) => a.id === b.id}
      onValueChange={(next: Choice | null) => onChange(next?.id ?? null)}
    >
      <ComboboxInput
        id={id}
        className={className}
        aria-label={ariaLabel}
        placeholder={
          query.isError ? 'Couldn’t load manufacturers' : placeholder
        }
        showClear={selected !== null}
        onBlur={onBlur}
        // Enter picks the highlighted one; with none it would submit a form.
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
          escapeKeepsChoices(event);
        }}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {query.isPending ? 'Loading…' : 'No manufacturer matches.'}
        </ComboboxEmpty>
        <ComboboxList>
          {(each: Choice) => (
            <ComboboxItem key={each.id} value={each}>
              <span className="truncate">
                {each.name}
                {each.note && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {each.note}
                  </span>
                )}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
