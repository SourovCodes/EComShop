import { describe, expect, it } from 'vitest';
import { budget, limiter } from './limiter.js';

describe('limiter', () => {
  it('runs at most `size` tasks at once, and every task in the end', async () => {
    const slot = limiter(3);
    let active = 0;
    let most = 0;
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        slot(async () => {
          active++;
          most = Math.max(most, active);
          await new Promise((resolve) => setTimeout(resolve, (i % 4) * 2));
          active--;
          return i;
        }),
      ),
    );
    expect(most).toBe(3);
    expect(results).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it('frees the slot when a task fails', async () => {
    const slot = limiter(1);
    await expect(slot(() => Promise.reject(new Error('no')))).rejects.toThrow(
      'no',
    );
    await expect(slot(async () => 'next')).resolves.toBe('next');
  });
});

describe('budget', () => {
  it('hands out at most its total, first come, first served', async () => {
    const reserve = budget(10);
    const first = await reserve(6);
    const order: string[] = [];
    const second = reserve(6).then((release) => {
      order.push('second');
      return release;
    });
    // Fits, but waits behind the second: no one jumps the queue.
    const third = reserve(1).then((release) => {
      order.push('third');
      return release;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(order).toEqual([]);
    first();
    first(); // a second release changes nothing
    (await second)();
    (await third)();
    expect(order).toEqual(['second', 'third']);
  });

  it('lets one larger than the total run alone', async () => {
    const reserve = budget(10);
    const big = await reserve(50);
    let small = false;
    const next = reserve(1).then((release) => {
      small = true;
      return release;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(small).toBe(false);
    big();
    (await next)();
    expect(small).toBe(true);
  });
});
