import { escapeKeepsChoices } from '@/components/forms/combobox-escape';
import { useQuery } from '@tanstack/react-query';
import { RefreshCwIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import {
  type KontorShopChoice,
  kontorShopChoices,
  kontorShopsQuery,
  refreshKontorShops,
} from '@/lib/kontor';

type Choice = KontorShopChoice;

/**
 * Picks the shop's Kontor shop from Kontor's list, searched by name; empty
 * for none. A saved ID that Kontor doesn't list stays, marked as such, and
 * while the list can't be read the ID is kept as it is.
 */
export function KontorShopPicker({
  id,
  value,
  onChange,
  onBlur,
  invalid,
}: {
  id: string;
  /** The Kontor shop ID; empty for none. */
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  invalid: boolean;
}) {
  const query = useQuery(kontorShopsQuery());
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      await refreshKontorShops();
    } catch (error) {
      toast.error(
        `Could not read Kontor’s shops. ${sentence(errorMessage(error))}`,
      );
    } finally {
      setRefreshing(false);
    }
  }

  // A failed refresh keeps the list already read (just noted below); only
  // with no list at all does the error take the picker's place.
  if (!query.data && !query.isError) {
    return (
      <p className="text-sm text-muted-foreground">Loading Kontor’s shops…</p>
    );
  }
  if (!query.data) {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-destructive">
          Could not read Kontor’s shops. {sentence(errorMessage(query.error))}
        </p>
        {value && (
          <p className="text-muted-foreground">
            Linked to Kontor shop{' '}
            <span className="font-mono text-xs">{value}</span>, kept as it is.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void query.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  const { choices, selected, missing } = kontorShopChoices(query.data, value);

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Combobox
          autoHighlight
          items={choices}
          value={selected}
          itemToStringLabel={(shop: Choice) => shop.name}
          isItemEqualToValue={(a: Choice, b: Choice) => a.id === b.id}
          onValueChange={(next: Choice | null) => onChange(next?.id ?? '')}
        >
          <ComboboxInput
            id={id}
            className="flex-1"
            placeholder="Not linked to Kontor"
            showClear={Boolean(selected)}
            aria-invalid={invalid}
            onBlur={onBlur}
            // Enter picks the highlighted shop; with none it would submit.
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
              escapeKeepsChoices(event);
            }}
          />
          <ComboboxContent>
            <ComboboxEmpty>No Kontor shop matches.</ComboboxEmpty>
            <ComboboxList>
              {(shop: Choice) => (
                <ComboboxItem key={shop.id} value={shop}>
                  {shop.missing ? (
                    <span className="truncate">
                      <span className="font-mono text-xs">{shop.id}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        not in Kontor
                      </span>
                    </span>
                  ) : (
                    <span className="truncate">{shop.name}</span>
                  )}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={refreshing}
          onClick={() => void refresh()}
          aria-label="Read Kontor’s shops again"
          title="Read Kontor’s shops again"
        >
          <RefreshCwIcon className={refreshing ? 'animate-spin' : undefined} />
        </Button>
      </div>
      {missing && (
        <p className="text-sm text-destructive">
          Kontor has no shop with this ID (any more). Pick another, or clear it.
        </p>
      )}
      {selected && !missing && (
        <p className="text-xs text-muted-foreground">
          ID <span className="font-mono">{selected.id}</span>
        </p>
      )}
      {query.isError && (
        <p className="text-xs text-muted-foreground">
          Couldn’t read Kontor’s shops again, so this list may be out of date.
        </p>
      )}
    </div>
  );
}

/** The message ending in a full stop. */
function sentence(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
