import type { PerServingNutrients } from '../../shared/types'
import { HIGH_ADDED_SUGARS_G, HIGH_SODIUM_MG } from '../../shared/thresholds'
import { formatInt, formatNumber, formatPercent, pluralize } from '../lib/format'
import { Card, cx } from './ui'

interface NutrientRow {
  label: string
  amount: string
  dv: string
  high?: boolean
}

export function NutritionPanel({
  perServing,
  servings,
}: {
  perServing: PerServingNutrients
  servings: number
}) {
  const rows: NutrientRow[] = [
    { label: 'Calories', amount: `${formatInt(perServing.energyKcal)} kcal`, dv: '—' },
    {
      label: 'Protein',
      amount: `${formatNumber(perServing.proteinG)} g`,
      dv: formatPercent(perServing.pctDv.protein),
    },
    {
      label: 'Total carbs',
      amount: `${formatNumber(perServing.carbsG)} g`,
      dv: formatPercent(perServing.pctDv.carbs),
    },
    {
      label: 'Fiber',
      amount: `${formatNumber(perServing.fiberG)} g`,
      dv: formatPercent(perServing.pctDv.fiber),
    },
    {
      label: 'Total fat',
      amount: `${formatNumber(perServing.fatG)} g`,
      dv: formatPercent(perServing.pctDv.fat),
    },
    {
      label: 'Saturated fat',
      amount: `${formatNumber(perServing.saturatedFatG)} g`,
      dv: formatPercent(perServing.pctDv.saturatedFat),
    },
    {
      label: 'Sodium',
      amount: `${formatInt(perServing.sodiumMg)} mg`,
      dv: formatPercent(perServing.pctDv.sodium),
      high: perServing.sodiumMg >= HIGH_SODIUM_MG - 1e-9,
    },
    {
      label: 'Total sugars',
      amount: `${formatNumber(perServing.totalSugarsG)} g`,
      dv: '—',
    },
    {
      label: 'Added sugars',
      amount: `${formatNumber(perServing.addedSugarsG)} g`,
      dv: formatPercent(perServing.pctDv.addedSugars),
      high: perServing.addedSugarsG >= HIGH_ADDED_SUGARS_G - 1e-9,
    },
  ]

  return (
    <Card tilt>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">Per-serving nutrition</h2>
        <p className="text-[12px] text-subtle tabular-nums">
          Per serving · {servings} {pluralize(servings, 'serving')}
        </p>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[280px] border-collapse text-sm">
          <caption className="sr-only">Per-serving nutrition and percent Daily Value</caption>
          <thead>
            <tr className="border-b border-line-strong text-left text-[10.5px] uppercase tracking-[0.1em] text-subtle">
              <th scope="col" className="pb-2 font-semibold">
                Nutrient
              </th>
              <th scope="col" className="pb-2 text-right font-semibold">
                Amount
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-semibold">
                %DV
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.label}
                className="nutrition-row border-b border-line transition-colors last:border-0 hover:bg-mist/70"
              >
                <th scope="row" className="py-2.5 pr-3 text-left font-normal text-muted">
                  {row.label}
                </th>
                <td
                  className={cx(
                    'py-2.5 text-right font-medium tabular-nums',
                    row.high ? 'text-warn' : 'text-ink',
                  )}
                >
                  {row.amount}
                  {row.high && (
                    <span className="ml-1.5 rounded bg-warn-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn ring-1 ring-inset ring-warn/15">
                      High
                    </span>
                  )}
                </td>
                <td className="py-2.5 pl-3 text-right tabular-nums text-subtle">{row.dv}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {perServing.addedSugarsEstimated && (
        <p className="mt-3 text-[12px] leading-relaxed text-warn">
          Added sugars not reported for some ingredients; using total sugars.
        </p>
      )}
      <p className="mt-3 border-t border-line pt-3 text-[12px] leading-relaxed text-subtle">
        Screening heuristics, not medical advice. %DV uses FDA Daily Values; 20% DV marks a high
        value per serving.
      </p>
    </Card>
  )
}
