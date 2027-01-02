import { useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowRightLeft, Pencil, RotateCcw, ShieldAlert, Undo2 } from 'lucide-react'
import type { AnalysisResult, Household, Recipe, SwapSuggestion } from '../../shared/types'
import { ConfettiBurst } from '../components/ConfettiBurst'
import { SwapCard } from '../components/SwapCard'
import {
  Button,
  Card,
  Eyebrow,
  PageHeader,
  QuickSteps,
  SectionHeading,
  StatusBadge,
  cx,
  helperClass,
} from '../components/ui'
import {
  formatCurrency,
  formatNumber,
  pluralize,
  sourceLabel,
} from '../lib/format'
import type { AppStore } from '../lib/store'
import { useTutorial } from '../components/Tutorial'

interface SwapGroup {
  key: string
  ingredientName: string
  recommended: SwapSuggestion[]
  blocked: SwapSuggestion[]
}

function groupSwaps(swaps: SwapSuggestion[]): SwapGroup[] {
  const groups: SwapGroup[] = []
  const byKey = new Map<string, SwapGroup>()
  for (const suggestion of swaps) {
    const key = suggestion.ingredientId ?? suggestion.ingredientName
    let group = byKey.get(key)
    if (!group) {
      group = {
        key,
        ingredientName: suggestion.ingredientName || 'Ingredient',
        recommended: [],
        blocked: [],
      }
      byKey.set(key, group)
      groups.push(group)
    }
    if (suggestion.status === 'blocked') group.blocked.push(suggestion)
    else group.recommended.push(suggestion)
  }
  return groups.sort(
    (a, b) => (a.recommended.length > 0 ? 0 : 1) - (b.recommended.length > 0 ? 0 : 1),
  )
}

function SwapsContent({
  store,
  recipe,
  analysis,
}: {
  store: AppStore
  recipe: Recipe
  analysis: AnalysisResult
}) {
  const household: Household = store.household
  const householdAllergies = new Set<string>(
    household.members.flatMap((member) => member.allergies),
  )
  const groups = groupSwaps(analysis.swaps)
  const recommended = analysis.swaps.filter((suggestion) => suggestion.status === 'recommended')
  const blockedCount = analysis.swaps.length - recommended.length
  const allergyRemovers = recommended.filter((suggestion) =>
    suggestion.removes.some((tag) => householdAllergies.has(tag)),
  ).length
  const lowerCostCount = recommended.filter(
    (suggestion) => suggestion.costDeltaUsd !== null && suggestion.costDeltaUsd < -0.005,
  ).length
  const lastSwap = store.appliedSwaps[store.appliedSwaps.length - 1]
  const { startTour } = useTutorial()
  const firstRecommendedGroupKey = groups.find((group) => group.recommended.length > 0)?.key
  const [burstKey, setBurstKey] = useState(0)

  const handleApplySwap = (suggestion: SwapSuggestion) => {
    store.applySwap(suggestion)
    setBurstKey((key) => key + 1)
  }

  const summaryParts: string[] = []
  summaryParts.push(
    `${recommended.length} recommended ${pluralize(recommended.length, 'swap')} for ${recipe.dishName || 'this recipe'}.`,
  )
  if (allergyRemovers > 0) {
    summaryParts.push(
      `${allergyRemovers} ${allergyRemovers === 1 ? 'removes' : 'remove'} an allergen someone in your household has.`,
    )
  }
  if (lowerCostCount > 0) {
    summaryParts.push(`${lowerCostCount} ${lowerCostCount === 1 ? 'costs' : 'cost'} less.`)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 5 of 5"
        art={ArrowRightLeft}
        title="Safer, cheaper swaps"
        description={summaryParts.join(' ')}
      >
        <p className="mt-3 text-[12.5px] leading-relaxed text-subtle">
          Per serving · {recipe.servings} {pluralize(recipe.servings, 'serving')} · Source:{' '}
          {sourceLabel(recipe.source)} · Applying a swap updates the recipe, re-runs the rules
          engine, and refreshes the verdict and cost.
        </p>
      </PageHeader>

      <QuickSteps
        steps={[
          {
            title: 'Pick a recommended swap',
            detail: 'Green chips show what it removes, and the cost change is shown too.',
          },
          {
            title: 'Press Apply swap',
            detail: 'The verdict and cost update instantly, and Undo is right there.',
          },
          {
            title: 'Ignore blocked swaps',
            detail: 'Red Not suitable cards would add an allergen and cannot be applied.',
          },
        ]}
        onStartTour={startTour}
      />

      {store.appliedSwaps.length > 0 && lastSwap && (
        <Card className="updated-verdict-card mb-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <Eyebrow>Updated verdict</Eyebrow>
              <h2 className="mt-1.5 text-[19px] font-semibold tracking-[-0.02em] text-ink">
                {lastSwap.label}
              </h2>
              <p className="mt-1 text-[12.5px] text-subtle">
                {store.appliedSwaps.length}{' '}
                {pluralize(store.appliedSwaps.length, 'swap')} applied · re-analyzed locally
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Undo2} onClick={store.undoLastSwap}>
                Undo
              </Button>
              <Button variant="primary" icon={ArrowRight} onClick={() => store.goTo('verdict')}>
                View updated verdict
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {analysis.perMember.map((verdict) => (
              <div
                key={verdict.memberId}
                className="keycap rounded-control p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-ink">
                    {verdict.memberName || 'Household member'}
                  </p>
                  <StatusBadge status={verdict.status} />
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{verdict.summary}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px] text-muted">
            <span>
              Cost per serving:{' '}
              <span className="font-semibold text-ink tabular-nums">
                {formatCurrency(analysis.cost.perServingUsd)}
              </span>
            </span>
            <span>
              Household meal:{' '}
              <span className="font-semibold text-ink tabular-nums">
                {formatCurrency(analysis.cost.householdMealUsd)}
              </span>
            </span>
            <span>
              Weekly budget share:{' '}
              <span className="font-semibold text-ink tabular-nums">
                {formatNumber(analysis.cost.pctWeeklyBudgetForHouseholdMeal, 1)}%
              </span>
            </span>
          </div>

          {store.appliedSwaps.length > 1 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-subtle">
              {store.appliedSwaps.map((swap, index) => (
                <li key={`${swap.ruleId}-${swap.ingredientId}-${index}`}>
                  {swap.label} ({swap.before.name} → {swap.after.name})
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {analysis.swaps.length === 0 ? (
        <Card>
          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">
            No swaps to suggest
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            No safer/cheaper swap in our table — check the label.
          </p>
          <p className={cx(helperClass, 'mt-2')}>
            Our swap table covers common allergens, sodium, added sugars, and lactose. A dietitian
            or clinician can help with substitutions not listed here.
          </p>
        </Card>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.key}>
              <SectionHeading
                title={`For ${group.ingredientName}`}
                meta={`${group.recommended.length} recommended${group.blocked.length > 0 ? ` · ${group.blocked.length} not suitable` : ''}`}
              />

              {group.recommended.length > 0 && (
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {group.recommended.map((suggestion, index) => (
                    <SwapCard
                      key={`${suggestion.ruleId}-${suggestion.ingredientId ?? index}`}
                      suggestion={suggestion}
                      onApply={handleApplySwap}
                      tourId={
                        group.key === firstRecommendedGroupKey && index === 0
                          ? 'apply-swap'
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}

              {group.blocked.length > 0 && (
                <div className="mt-4">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-danger">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Not suitable for your household
                  </p>
                  <div className="mt-2 grid gap-4 md:grid-cols-2">
                    {group.blocked.map((suggestion, index) => (
                      <SwapCard
                        key={`${suggestion.ruleId}-${suggestion.ingredientId ?? index}`}
                        suggestion={suggestion}
                        onApply={handleApplySwap}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {blockedCount > 0 && analysis.swaps.length > 0 && (
        <p className={cx(helperClass, 'mt-6')}>
          {blockedCount} {pluralize(blockedCount, 'swap')} marked not suitable for your household.
          Check the label on any substitute.
        </p>
      )}

      <div className="mt-8 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="secondary" icon={ArrowLeft} onClick={() => store.goTo('verdict')}>
          Back to Verdict
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button variant="ghost" icon={Pencil} onClick={() => store.goTo('review')}>
            Edit ingredients
          </Button>
          <Button variant="secondary" icon={RotateCcw} onClick={store.startOver}>
            Start over
          </Button>
        </div>
      </div>
      <p className={cx(helperClass, 'mt-2')}>
        Start over clears the recipe and swaps but keeps your household profile.
      </p>
      {burstKey > 0 && <ConfettiBurst key={burstKey} />}
    </div>
  )
}

export function SwapsScreen({ store }: { store: AppStore }) {
  if (!store.recipe || !store.analysis) {
    return (
      <Card>
        <p className="text-sm font-medium text-ink">No analysis yet.</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Analyze a recipe first to see swaps for your household.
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
  return <SwapsContent store={store} recipe={store.recipe} analysis={store.analysis} />
}
