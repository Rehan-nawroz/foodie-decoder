import type { CostBreakdown } from '../../shared/types'
import { formatCurrency, formatNumber, pluralize } from '../lib/format'
import { Card } from './ui'

export function CostCard({
  cost,
  householdSize,
  budgetUsd,
}: {
  cost: CostBreakdown
  householdSize: number
  budgetUsd: number
}) {
  const pct = cost.pctWeeklyBudgetForHouseholdMeal
  const barPct = Math.max(0, Math.min(100, pct))

  return (
    <Card tilt>
      <h2 className="text-[15px] font-semibold tracking-tight text-ink">Cost</h2>
      <p className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink tabular-nums">
        {formatCurrency(cost.perServingUsd)}{' '}
        <span className="text-[14px] font-medium tracking-normal text-muted">/ serving</span>
      </p>
      <p className="mt-2 text-[12.5px] leading-relaxed text-subtle">
        Household meal for {householdSize} {pluralize(householdSize, 'member')}:{' '}
        <span className="font-medium text-ink tabular-nums">
          {formatCurrency(cost.householdMealUsd)}
        </span>
      </p>

      <div className="mt-5">
        <div className="flex items-baseline justify-between text-[12.5px]">
          <span className="text-muted">Share of weekly budget</span>
          <span className="font-semibold text-ink tabular-nums">{formatNumber(pct, 1)}%</span>
        </div>
        <div
          className="progress3d mt-2 h-2 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(barPct)}
          aria-label="Share of weekly budget for one household meal"
        >
          <div
            className="progress3d-fill h-full rounded-full transition-[width] duration-500 ease-out"
            style={{ width: `${barPct}%` }}
          />
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-2.5 border-t border-line pt-4 text-sm">
        <div className="keycap rounded-control px-3 py-2.5">
          <dt className="text-[11.5px] text-subtle">Recipe total</dt>
          <dd className="mt-0.5 font-semibold text-ink tabular-nums">
            {formatCurrency(cost.recipeUsd)}
          </dd>
        </div>
        <div className="keycap rounded-control px-3 py-2.5">
          <dt className="text-[11.5px] text-subtle">Weekly budget</dt>
          <dd className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrency(budgetUsd)}</dd>
        </div>
        <div className="keycap rounded-control px-3 py-2.5">
          <dt className="text-[11.5px] text-subtle">Meals like this per week</dt>
          <dd className="mt-0.5 font-semibold text-ink tabular-nums">
            {cost.mealsAffordablePerWeek}
          </dd>
        </div>
        <div className="keycap rounded-control px-3 py-2.5">
          <dt className="text-[11.5px] text-subtle">Priced ingredients</dt>
          <dd className="mt-0.5 font-semibold text-ink tabular-nums">
            {cost.pricedIngredientCount}
          </dd>
        </div>
      </dl>

      {(cost.unpricedCount > 0 || cost.pantryStapleCount > 0) && (
        <div className="mt-4 space-y-1 border-t border-line pt-4 text-[12px] leading-relaxed text-subtle">
          {cost.unpricedCount > 0 && (
            <p>
              Cost excludes {cost.unpricedCount} {pluralize(cost.unpricedCount, 'ingredient')} with
              no price estimate.
            </p>
          )}
          {cost.pantryStapleCount > 0 && (
            <p>Pantry staples (salt, pepper, water) are counted at $0.</p>
          )}
        </div>
      )}

      <p className="mt-4 text-[11.5px] leading-relaxed text-subtle">
        Estimated from USDA ERS/BLS U.S. average retail prices, November 2026; actual shelf prices
        vary.
      </p>
    </Card>
  )
}
