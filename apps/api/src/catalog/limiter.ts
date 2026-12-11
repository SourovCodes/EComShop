/** Runs a task when there's room for it. */
export type Slot = <T>(task: () => Promise<T>) => Promise<T>;

/** Runs every task at once. */
export const unlimited: Slot = (task) => task();

/** Runs at most `size` of the given tasks at once; the rest wait their turn. */
export function limiter(size: number): Slot {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // A finished task hands its slot straight to the next one waiting.
    if (active >= size) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      active++;
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

/** Reserves `weight` units until the returned function is called. */
export type Reserve = (weight: number) => Promise<() => void>;

/** Reserves nothing. */
export const noReserve: Reserve = () => Promise.resolve(() => {});

/**
 * Hands out at most `total` units at once (bytes of memory, say), first
 * come, first served: a reservation waits until there's room for it. One
 * larger than `total` counts as `total`, so it still runs, alone.
 */
export function budget(total: number): Reserve {
  let free = total;
  const waiting: Array<{ weight: number; grant: () => void }> = [];
  const grantWaiting = () => {
    while (waiting.length > 0 && waiting[0].weight <= free) {
      const next = waiting.shift()!;
      free -= next.weight;
      next.grant();
    }
  };
  return async (asked) => {
    const weight = Math.min(Math.max(0, asked), total);
    if (waiting.length === 0 && weight <= free) free -= weight;
    else await new Promise<void>((grant) => waiting.push({ weight, grant }));
    let released = false;
    return () => {
      if (released) return;
      released = true;
      free += weight;
      grantWaiting();
    };
  };
}
