import type { ReportDto } from '../service.js';

export const REFERENCE_PRICE_DISCLOSURE = 'Monetary values are based on reference selling prices and do not represent actual procurement or acquisition expenditures.';
export const RECORDED_PURCHASE_COST_DISCLOSURE = 'Recorded spend includes only inbound receipts with recorded unit acquisition cost. Unpriced receipts are excluded and are not estimated from reference selling prices; this is not a complete procurement-expenditure total.';

export function getReportDisclosure(report: ReportDto): string | null {
  if (report.report === 'inventory_evaluation') return REFERENCE_PRICE_DISCLOSURE;
  if (report.report === 'annual_purchases' || report.report === 'spending') return RECORDED_PURCHASE_COST_DISCLOSURE;
  return null;
}
