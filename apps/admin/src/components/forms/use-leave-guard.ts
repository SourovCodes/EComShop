import { useRef } from 'react';
import { useBlocker } from '@tanstack/react-router';

/**
 * Asks before leaving a page with unsaved changes: in-app links, back and
 * forward, and closing or reloading the tab. Call `markSaved()` right before
 * navigating away after a successful save.
 */
export function useLeaveGuard(isDirty: () => boolean) {
  const saved = useRef(false);
  const shouldGuard = () => !saved.current && isDirty();

  useBlocker({
    shouldBlockFn: () =>
      shouldGuard() &&
      !window.confirm('You have unsaved changes. Leave without saving?'),
    enableBeforeUnload: shouldGuard,
  });

  return {
    markSaved: () => {
      saved.current = true;
    },
  };
}
