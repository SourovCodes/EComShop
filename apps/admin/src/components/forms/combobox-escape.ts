import type { KeyboardEvent } from 'react';

/**
 * For a multiple Combobox's input `onKeyDown`. Escape with the list open
 * closes only the list, not a side panel around it. With the list closed,
 * Base UI would clear every chosen item: skip that, so nothing is lost by a
 * stray Escape (and a side panel around it closes as usual).
 */
export function escapeKeepsChoices(
  event: KeyboardEvent<HTMLInputElement> & {
    preventBaseUIHandler: () => void;
  },
) {
  if (event.key !== 'Escape') return;
  if (event.currentTarget.getAttribute('aria-expanded') === 'true') {
    event.stopPropagation();
  } else {
    event.preventBaseUIHandler();
  }
}
