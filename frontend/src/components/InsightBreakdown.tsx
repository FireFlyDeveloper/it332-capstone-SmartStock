import type { AnalyticsInsightKey } from '../api'

interface Props {
  interpretations: Partial<Record<AnalyticsInsightKey, string>>
}

const insightItems: Array<{ key: AnalyticsInsightKey; label: string }> = [
  { key: 'monthlySalesTransactions', label: 'Monthly sales and transactions' },
  { key: 'monthlyGrossOrderValue', label: 'Monthly sales value' },
  { key: 'annualPurchasedMaterials', label: 'Annual purchased materials' },
  { key: 'inventoryMovement', label: 'Monthly inventory movement' },
  { key: 'demandForecast', label: 'Demand forecast' },
]

export default function InsightBreakdown({ interpretations }: Props) {
  return (
    <details className="rounded-xl border border-slate-200 bg-white/80 p-4">
      <summary className="cursor-pointer select-none text-sm font-semibold text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500">
        Analysis
      </summary>
      <ul className="mt-4 space-y-3">
        {insightItems.map(({ key, label }) => (
          <li key={key} className="border-l-2 border-indigo-100 pl-4 text-sm text-slate-600">
            <h4 className="font-semibold text-slate-800">{label}</h4>
            <p className="mt-1">{interpretations[key]?.trim() || 'No interpretation is available.'}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}
