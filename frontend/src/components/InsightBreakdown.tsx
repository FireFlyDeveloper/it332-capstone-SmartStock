import type { AnalyticsInsightKey } from '../api'

interface Props {
  interpretations: Partial<Record<AnalyticsInsightKey, string>>
}

const sections: Array<{
  number: string
  objective: string
  interpretations: Array<{ key: AnalyticsInsightKey; label: string }>
}> = [
  {
    number: '3.1',
    objective: 'Analyze monthly sales and transaction trends to visualize business performance.',
    interpretations: [
      { key: 'monthlySalesTransactions', label: 'Monthly sales and transactions' },
      { key: 'monthlyGrossOrderValue', label: 'Monthly sales value' },
    ],
  },
  {
    number: '3.2',
    objective: 'Identify purchased materials on an annual basis for long-term procurement planning.',
    interpretations: [{ key: 'annualPurchasedMaterials', label: 'Annual purchased materials' }],
  },
  {
    number: '3.3',
    objective: 'Monitor monthly inventory movements by classifying items into fast-moving and slow-moving categories.',
    interpretations: [{ key: 'inventoryMovement', label: 'Monthly inventory movement' }],
  },
  {
    number: '3.4',
    objective: 'Apply statistical forecasting using historical sales data to forecast future demand of products which helps in proactively stocking inventory and making better decisions.',
    interpretations: [{ key: 'demandForecast', label: 'Demand forecast' }],
  },
  {
    number: '3.5',
    objective: 'Generate detailed reports that provide information for forecasting demand and track spending.',
    interpretations: [
      { key: 'demandForecast', label: 'Demand forecasting' },
      { key: 'annualPurchasedMaterials', label: 'Spending and purchased materials' },
    ],
  },
]

export default function InsightBreakdown({ interpretations }: Props) {
  return (
    <details className="rounded-xl border border-slate-200 bg-white/80 p-4">
      <summary className="cursor-pointer select-none text-sm font-semibold text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500">
        Analysis
      </summary>
      <div className="mt-4 space-y-4">
        {sections.map((section) => (
          <section key={section.number} aria-labelledby={`insight-objective-${section.number}`}>
            <h4 id={`insight-objective-${section.number}`} className="text-sm font-semibold text-slate-800">
              Objective {section.number}: {section.objective}
            </h4>
            <ul className="mt-2 space-y-2 border-l-2 border-indigo-100 pl-4">
              {section.interpretations.map(({ key, label }) => (
                <li key={label} className="text-sm text-slate-600">
                  <span className="font-medium text-slate-700">{label}: </span>
                  {interpretations[key]?.trim() || 'No interpretation is available for this objective.'}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}
