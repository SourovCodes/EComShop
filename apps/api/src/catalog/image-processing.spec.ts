import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  cpusFromQuota,
  prepareImage,
  PROCESSING,
  processingPlan,
} from './image-processing.js';

describe('cpusFromQuota', () => {
  it('reads a container’s CPU limit', () => {
    expect(cpusFromQuota('100000', '100000\n')).toBe(1);
    expect(cpusFromQuota('400000', '100000')).toBe(4);
    expect(cpusFromQuota('150000', '100000')).toBe(2);
    expect(cpusFromQuota('20000', '100000')).toBe(1);
  });

  it('answers null without a limit (v2 "max", v1 -1) or for anything else', () => {
    expect(cpusFromQuota('max', '100000')).toBeNull();
    expect(cpusFromQuota('-1\n', '100000\n')).toBeNull();
    expect(cpusFromQuota('', '')).toBeNull();
    expect(cpusFromQuota('nonsense', '100000')).toBeNull();
  });
});

describe('processingPlan', () => {
  it('2 images per CPU, at most 3, and spare CPUs as threads', () => {
    expect(processingPlan(1)).toEqual({ slots: 2, threads: 1 });
    expect(processingPlan(2)).toEqual({ slots: 3, threads: 1 });
    expect(processingPlan(4)).toEqual({ slots: 3, threads: 1 });
    expect(processingPlan(12)).toEqual({ slots: 3, threads: 4 });
  });
});

describe('prepareImage in the background', () => {
  it('processes at most PROCESSING.slots images at once', async () => {
    const file = await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: '#c33' },
    })
      .jpeg()
      .toBuffer();
    let most = 0;
    let done = false;
    const watch = (async () => {
      while (!done) {
        most = Math.max(most, sharp.counters().process);
        await new Promise((resolve) => setImmediate(resolve));
      }
    })();
    const images = await Promise.all(
      Array.from({ length: 12 }, () =>
        prepareImage(file, { background: true }),
      ),
    );
    done = true;
    await watch;
    expect(images).toHaveLength(12);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(PROCESSING.slots);
  });
});
