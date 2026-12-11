/**
 * XLSX report exporter — renders stable SmartStock report DTOs to an Excel workbook buffer.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import ExcelJS from 'exceljs';
import type { ReportDto } from '../service.js';

function titleFor(report: ReportDto): string {
  if (report.report === 'spending') return 'Estimated Annual Procurement Spending';
  return report.report
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function stringifyValue(value: unknown): string | number {
  if (typeof value === 'number') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

export async function exportReportXlsx(report: ReportDto): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SmartStock';
  workbook.created = new Date('2026-01-01T00:00:00.000Z');
  workbook.modified = new Date('2026-01-01T00:00:00.000Z');

  const worksheet = workbook.addWorksheet('Report');
  worksheet.addRow(['SMARTSTOCK']);
  worksheet.addRow([titleFor(report)]);
  if ('year' in report) worksheet.addRow(['Year', report.year]);
  if ('formula' in report) worksheet.addRow(['Formula', report.formula]);
  if ('disclaimer' in report) worksheet.addRow(['Disclaimer', report.disclaimer]);
  if ('method' in report) {
    if (report.report === 'forecast') {
      worksheet.addRow(['Method', report.method]);
      worksheet.addRow(['Alpha', report.alpha]);
      worksheet.addRow(['Horizon months', report.horizonMonths]);
      worksheet.addRow(['History months', report.historyMonths]);
      worksheet.addRow(['Minimum positive months', report.minimumPositiveMonths]);
      worksheet.addRow(['Assumption', report.assumption]);
    } else {
      worksheet.addRow(['Tracking start', report.trackingStart ?? 'No history']);
      worksheet.addRow(['Generated at', report.generatedAt]);
      worksheet.addRow(['Method', report.method]);
      worksheet.addRow(['Assumption', report.assumption]);
    }
  }
  worksheet.addRow([]);
  worksheet.addRow(['Totals']);
  for (const [key, value] of Object.entries(report.totals)) {
    worksheet.addRow([key, stringifyValue(value)]);
  }
  worksheet.addRow([]);

  if (report.report === 'policy_performance') {
    worksheet.addRow([]);
    worksheet.addRow(['Observed policy-period comparisons (not causal effects)']);
    worksheet.addRow(['Product', 'SKU', 'Reorder point', 'Started at', 'Ended at', 'Tracking days', 'Average on hand', 'Days at/below', 'Percent at/below', 'Out-of-stock days']);
    for (const row of report.rows) for (const period of row.policyPeriods) worksheet.addRow([
      row.name, row.sku, period.reorderPoint, period.startedAt, period.endedAt ?? 'Current', period.trackingDays,
      period.timeWeightedAverageOnHand ?? '', period.daysAtOrBelowReorderPoint, period.percentTimeAtOrBelowReorderPoint ?? '', period.outOfStockDays,
    ]);
    worksheet.addRow(['Caveat', 'No missed demand, lead-time, holding-cost, or causal effects are estimated.']);
  } else if (report.rows.length > 0) {
    const headers = Object.keys(report.rows[0]);
    worksheet.addRow(headers);
    for (const row of report.rows) {
      worksheet.addRow(headers.map((header) => stringifyValue((row as Record<string, unknown>)[header])));
    }
  } else {
    worksheet.addRow(['No rows available']);
  }

  worksheet.columns.forEach((column) => {
    column.width = 22;
  });
  worksheet.getRow(1).font = { bold: true, size: 16 };
  worksheet.getRow(5).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
