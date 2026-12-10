import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { exportReportXlsx } from './xlsx.js';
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

async function workbookText(report: ReportDto): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const buffer = await exportReportXlsx(report);
  await workbook.xlsx.load(buffer as never);
  return workbook.worksheets.flatMap((sheet) => sheet.getSheetValues().flatMap((row) => Array.isArray(row) ? row : []))
    .map((value) => String(value ?? '')).join('\n');
}

describe('XLSX report disclosures', () => {
  it('includes the reference-selling-price disclaimer with inventory valuation', async () => {
    const text = await workbookText(inventoryReport);
    expect(text).toContain('Disclaimer');
    expect(text).toContain('Monetary values are based on reference selling prices and do not represent actual procurement or acquisition expenditures.');
  });

  it('distinguishes recorded purchase cost from complete procurement expenditure', async () => {
    const text = await workbookText(purchaseReport);
    expect(text).toContain('Unpriced receipts are excluded');
    expect(text).toContain('this is not a complete procurement-expenditure total');
  });
});
