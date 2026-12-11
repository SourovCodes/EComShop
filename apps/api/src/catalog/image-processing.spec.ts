import { describe, expect, it } from 'vitest';
import { cpusFromCgroup } from './image-processing.js';

describe('cpusFromCgroup', () => {
  it('reads a container’s CPU limit', () => {
    expect(cpusFromCgroup('100000 100000\n')).toBe(1);
    expect(cpusFromCgroup('400000 100000')).toBe(4);
    expect(cpusFromCgroup('150000 100000')).toBe(2);
    expect(cpusFromCgroup('20000 100000')).toBe(1);
  });

  it('answers null without a limit or for anything else', () => {
    expect(cpusFromCgroup('max 100000')).toBeNull();
    expect(cpusFromCgroup('')).toBeNull();
    expect(cpusFromCgroup('nonsense')).toBeNull();
  });
});
