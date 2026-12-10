import { describe, expect, it } from 'vitest';
import { exportReportCsv } from './csv.js';
import type { ReportDto } from '../service.js';

const inventoryReport = {
  report: 'inventory_evaluation',
  totals: { products: 1, totalStock: 2, totalInventoryValue: 150, lowStockCount: 0 },
  rows: [{ sku: 'GLS-1', name: 'Clear Glass', category: 'glass', stock: 2, unit: 'sheet', unitPrice: 75, inventoryValue: 150, threshold: 1, stockStatus: 'healthy' }],
} satisfies ReportDto;

const purchaseReport = {
  report: 'annual_purchases',
  year: 2026,
  totals: { groups: 1, transactionCount: 1, totalQuantity: 2, totalCost: 125.5, unpricedReceiptCount: 1, unpricedQuantity: 3 },
  rows: [{ materialType: 'glass', supplier: '', productId: 'id', productName: 'Clear Glass', sku: 'GLS-1', unit: 'sheet', transactionCount: 1, totalQuantity: 2, totalCost: 125.5, unpricedReceiptCount: 1, unpricedQuantity: 3 }],
} satisfies ReportDto;

describe('CSV report disclosures', () => {
  it('includes the reference-selling-price disclaimer with inventory valuation', () => {
    const csv = exportReportCsv(inventoryReport).toString('utf8');
    expect(csv).toContain('Disclaimer');
    expect(csv).toContain('Monetary values are based on reference selling prices and do not represent actual procurement or acquisition expenditures.');
  });

  it('distinguishes recorded purchase cost from complete procurement expenditure', () => {
    const csv = exportReportCsv(purchaseReport).toString('utf8');
    expect(csv).toContain('Unpriced receipts are excluded');
    expect(csv).toContain('this is not a complete procurement-expenditure total');
  });
});
