import { describe, expect, it } from 'vitest';
import { generateTrackingReference } from './reference.js';

describe('secure order tracking references', () => {
  it('uses UTC year plus a 96-bit uppercase hexadecimal token', () => {
    const reference = generateTrackingReference(new Date('2026-12-10T00:30:00.000Z'));

    expect(reference).toMatch(/^SS-2026-[A-F0-9]{24}$/);
    expect(reference).toHaveLength(32);
  });

  it('generates distinct references for newly created orders', () => {
    const references = Array.from({ length: 100 }, () => generateTrackingReference());

    expect(new Set(references).size).toBe(references.length);
  });
});
