import { describe, expect, it } from 'vitest';
import reports from './Reports.tsx?raw';

describe('report financial disclosures', () => {
  it('distinguishes estimated reference-price inventory value from recorded purchase cost', () => {
    expect(reports).toContain('Inventory Value Estimate');
    expect(reports).toContain('Monetary values are based on reference selling prices and do not represent actual procurement or acquisition expenditures.');
    expect(reports).toContain('Recorded receipt acquisition costs only. Unpriced receipts are excluded');
    expect(reports).toContain('Recorded purchase cost');
    expect(reports).toContain('Estimated stock value');
    expect(reports).toContain('this is not a complete procurement-expenditure total');
  });
});
