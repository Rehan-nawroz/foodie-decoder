import { ArrowLeft, ArrowRightLeft } from 'lucide-react'
import { DISCLAIMER, OFF_ATTRIBUTION } from '../../shared/constants'
import type { AnalysisResult, Household, Member, Recipe, Status } from '../../shared/types'
import { STATUSES } from '../../shared/types'
import { CostCard } from '../components/CostCard'
import { useOpenSources } from '../components/Layout'
import { MemberCard } from '../components/MemberCard'
import { NutritionPanel } from '../components/NutritionPanel'
import {
  Button,
  Callout,
  Card,
  ConfidencePill,
  PageHeader,
  STATUS_STYLES,
  SourcesLink,
  cx,
} from '../components/ui'
import {
  allergenLabel,
  formatGrams,
  formatInt,
  formatNumber,
  pluralize,
  sourceLabel,
} from '../lib/format'
import type { AppStore } from '../lib/store'

const STATUS_PRIORITY: Record<Status, number> = {
  DANGER: 3,
  UNKNOWN: 2,
  CAUTION: 1,
  OK: 0,
}

function formatMaybe(value: number | null | undefined, unit: string, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${digits === 0 ? formatInt(value) : formatNumber(value, digits)} ${unit}`
}

function VerdictContent({
  store,
  recipe,
  analysis,
}: {
  store: AppStore
  recipe: Recipe
  analysis: AnalysisResult
}) {
  const household: Household = store.household
  const memberById = new Map<string, Member>(household.members.map((member) => [member.id, member]))
  const sortedVerdicts = [...analysis.perMember].sort(
    (a, b) => STATUS_PRIORITY[b.status] - STATUS_PRIORITY[a.status],
  )
  const statusCounts = STATUSES.map((status) => ({
    status,
    count: analysis.perMember.filter((verdict) => verdict.status === status).length,
  })).filter((entry) => entry.count > 0)
  const recommendedSwapCount = analysis.swaps.filter(
    (suggestion) => suggestion.status === 'recommended',
  ).length
  const hasPackaged = analysis.resolved.some((item) => item.item?.origin === 'off')
  const openSources = useOpenSources()

  return (
    <div>
      <PageHeader
        eyebrow="Step 4 of 5"
        title={recipe.dishName || 'Untitled recipe'}
        description={`Per serving · ${recipe.servings} ${pluralize(recipe.servings, 'serving')} · Source: ${sourceLabel(recipe.source)}`}
      />

      <Card className="mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">
              Overall household summary
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {statusCounts.map(({ status, count }) => {
                const style = STATUS_STYLES[status]
                const Icon = style.icon
                return (
                  <span
                    key={status}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums',
                      style.badge,
                    )}
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {count} {status}
                  </span>
                )
              })}
            </div>
          </div>
          <div className="max-w-md">
            <p className="text-[12px] leading-relaxed text-subtle">{DISCLAIMER}</p>
            <div className="mt-1 -ml-2.5">
              <SourcesLink onClick={openSources} label="Sources & method" />
            </div>
            {hasPackaged && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-subtle">
                Packaged product data: {OFF_ATTRIBUTION}{' '}
                <a
                  href="https://world.openfoodfacts.org/terms-of-use"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-accent hover:text-accent-dark hover:underline hover:underline-offset-4"
                >
                  Open Food Facts terms of use
                </a>
              </p>
            )}
          </div>
        </div>
      </Card>

      {analysis.unresolvedCount > 0 && (
        <Callout
          tone="warn"
          title={`${analysis.unresolvedCount} ${pluralize(analysis.unresolvedCount, 'ingredient')} could not be verified`}
          className="mb-6"
          action={
            <Button variant="secondary" onClick={() => store.goTo('review')}>
              Review ingredients
            </Button>
          }
        >
          <p>Could not verify — treat as may contain; check the label.</p>
          {analysis.unresolvedNames.length > 0 && (
            <p className="mt-1">Unresolved: {analysis.unresolvedNames.join(', ')}.</p>
          )}
        </Callout>
      )}

      {store.appliedSwaps.length > 0 && (
        <Callout
          tone="ok"
          title={`${store.appliedSwaps.length} ${pluralize(store.appliedSwaps.length, 'swap')} applied`}
          className="mb-6"
          action={
            <Button variant="secondary" onClick={store.undoLastSwap}>
              Undo last swap
            </Button>
          }
        >
          <ul className="list-disc space-y-1 pl-4">
            {store.appliedSwaps.map((swap, index) => (
              <li key={`${swap.ruleId}-${swap.ingredientId}-${index}`}>{swap.label}</li>
            ))}
          </ul>
        </Callout>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <NutritionPanel perServing={analysis.perServing} servings={recipe.servings} />
        </div>
        <div className="lg:col-span-5">
          <CostCard
            cost={analysis.cost}
            householdSize={household.members.length}
            budgetUsd={household.weeklyBudgetUsd}
          />
        </div>
      </div>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Household verdicts</h2>
          <p className="text-[12.5px] text-subtle">DANGER first, then UNKNOWN, CAUTION, OK</p>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {sortedVerdicts.map((verdict) => (
            <MemberCard
              key={verdict.memberId}
              verdict={verdict}
              member={memberById.get(verdict.memberId)}
            />
          ))}
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Ingredient breakdown</h2>
          <p className="text-[12.5px] text-subtle">Per ingredient, as entered</p>
        </div>
        <div className="mt-4 overflow-hidden rounded-card border border-line bg-canvas shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <caption className="sr-only">
                Ingredient breakdown with grams, calories, sodium, sugars, allergens, and
                confidence
              </caption>
              <thead>
                <tr className="border-b border-line bg-mist text-left text-[11px] uppercase tracking-[0.08em] text-subtle">
                  <th scope="col" className="px-4 py-3 font-medium">
                    Ingredient
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Grams
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Calories
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Sodium
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Sugars
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Allergens
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Confidence / source
                  </th>
                </tr>
              </thead>
              <tbody>
                {analysis.resolved.map((item, index) => {
                  const sourceText =
                    item.item?.origin === 'off'
                      ? 'Open Food Facts'
                      : item.item?.origin === 'fdc'
                        ? 'USDA FDC (online)'
                        : item.resolution === 'override'
                          ? 'Documented override'
                          : item.resolution === 'catalog'
                            ? 'USDA FDC'
                            : 'No match'
                  return (
                    <tr
                      key={item.id ?? index}
                      className="border-b border-line align-top last:border-0"
                    >
                      <th scope="row" className="px-4 py-3 text-left font-medium text-ink">
                        <span>{item.name || 'Unnamed ingredient'}</span>
                        {item.raw && item.raw !== item.name && (
                          <p className="mt-0.5 text-[11.5px] font-normal text-subtle">
                            &ldquo;{item.raw}&rdquo;
                          </p>
                        )}
                        {item.unresolved && (
                          <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-unknown">
                            UNKNOWN
                          </p>
                        )}
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {formatGrams(item.grams)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {formatMaybe(item.nutrients?.energyKcal, 'kcal')}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {formatMaybe(item.nutrients?.sodiumMg, 'mg')}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted">
                        {formatMaybe(item.nutrients?.totalSugarsG, 'g', 1)}
                      </td>
                      <td className="px-4 py-3 text-[12.5px] leading-relaxed text-muted">
                        <p
                          className={
                            item.allergens.length === 0 && item.item?.allergensUnknown
                              ? 'font-medium text-warn'
                              : undefined
                          }
                        >
                          {item.allergens.length > 0
                            ? item.allergens.map(allergenLabel).join(', ')
                            : item.item?.allergensUnknown
                              ? 'Not listed — check the label'
                              : 'None listed'}
                        </p>
                        {item.traces.length > 0 && (
                          <p className="mt-0.5 text-warn">
                            May contain: {item.traces.map(allergenLabel).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ConfidencePill confidence={item.confidence} />
                        <p className="mt-1 text-[11.5px] text-subtle">{sourceText}</p>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="secondary" icon={ArrowLeft} onClick={() => store.goTo('review')}>
          Back to Review
        </Button>
        <Button variant="primary" icon={ArrowRightLeft} onClick={() => store.goTo('swaps')}>
          See swaps ({recommendedSwapCount})
        </Button>
      </div>
    </div>
  )
}

export function VerdictScreen({ store }: { store: AppStore }) {
  if (!store.recipe || !store.analysis) {
    return (
      <Card>
        <p className="text-sm font-medium text-ink">No analysis yet.</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Check the ingredients and press Analyze household to see the verdict.
        </p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => store.goTo(store.recipe ? 'review' : 'input')}
        >
          {store.recipe ? 'Back to Review' : 'Back to Input'}
        </Button>
      </Card>
    )
  }
  return <VerdictContent store={store} recipe={store.recipe} analysis={store.analysis} />
}
