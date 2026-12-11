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
