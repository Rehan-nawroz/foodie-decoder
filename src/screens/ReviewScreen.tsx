import { useMemo, useState } from 'react'
import { ArrowRight, ClipboardList, Minus, Plus, Search } from 'lucide-react'
import { OFF_ATTRIBUTION } from '../../shared/constants'
import type { Recipe } from '../../shared/types'
import { resolveRecipe } from '../../shared/catalog'
import { IngredientRow } from '../components/IngredientRow'
import {
  Button,
  Callout,
  Card,
  PageHeader,
  QuickSteps,
  cx,
  helperClass,
  inlineLinkClass,
  inputClass,
  labelClass,
} from '../components/ui'
import { ApiError, resolveNamesApi } from '../lib/api'
import { pluralize, sourceLabel } from '../lib/format'
import {
  addIngredient,
  removeIngredient,
  updateIngredient,
  validateDraft,
} from '../lib/recipe'
import type { AppStore } from '../lib/store'
import { useTutorial } from '../components/Tutorial'

const STEPPER_CLASS =
  'slab3d inline-flex h-11 w-11 items-center justify-center rounded-control text-ink disabled:pointer-events-none disabled:opacity-40'

function ReviewContent({ store, recipe }: { store: AppStore; recipe: Recipe }) {
  const { data } = store
  const { startTour } = useTutorial()
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupMessage, setLookupMessage] = useState<string | null>(null)
  const resolved = useMemo(
    () => resolveRecipe(recipe, data.catalog, data.fdcCache, data.overrides),
    [recipe, data],
  )
  const draft = validateDraft(recipe)
  const errors = draft.errors
  const warnings = draft.warnings
  const unverifiedCount = resolved.filter((item) => item.unresolved).length
  const ingredientCount = recipe.ingredients.length
  const canAnalyze = ingredientCount > 0 && errors.length === 0
  const hasPackaged = recipe.ingredients.some((ingredient) => ingredient.source === 'packaged')
  const unmatchedNames = Array.from(
    new Set(
      resolved
        .filter((item) => item.unresolvedReasons.includes('unmatched'))
        .map((item) => item.name.trim())
        .filter(Boolean),
    ),
  )

  const handleAdd = () => store.updateRecipe(addIngredient(recipe))

  const handleAnalyze = () => {
    store.analyze()
  }

  const handleOnlineLookup = async () => {
    if (lookingUp || unmatchedNames.length === 0) return
    setLookingUp(true)
    setLookupMessage(null)
    try {
      const response = await resolveNamesApi(unmatchedNames.slice(0, 30))
      const matched = store.applyOnlineMatches(response.results)
      const missing = response.results.filter((result) => !result.match).length
      if (matched > 0) {
        setLookupMessage(
          `USDA FoodData Central matched ${matched} of ${unmatchedNames.length} ${
            unmatchedNames.length === 1 ? 'ingredient' : 'ingredients'
          }. Allergen data for online matches stays unverified — check the label.${
            missing > 0 ? ` ${missing} still unmatched and UNKNOWN.` : ''
          }`,
        )
      } else {
        setLookupMessage(
          "USDA FoodData Central didn't find a confident match. Unmatched rows stay UNKNOWN.",
        )
      }
    } catch (error) {
      setLookupMessage(
        error instanceof ApiError
          ? error.message
          : 'Online lookup is unavailable right now. Unmatched rows stay UNKNOWN.',
      )
    } finally {
      setLookingUp(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 3 of 5"
        art={ClipboardList}
        title="Check the ingredients"
        description="Every value is editable. Fix names, quantities, units, or catalog matches before analysis — nothing is analyzed until you press the button."
      />

      <QuickSteps
        steps={[
          {
            title: 'Check each ingredient',
            detail: 'Edit the name, amount, unit, or food match if something looks wrong.',
          },
          {
            title: 'Look at the confidence pill',
            detail: 'High means a strong match; anything unverified stays UNKNOWN.',
          },
          {
            title: 'Press Analyze household',
            detail: "You'll get a per-person verdict with reasons and swaps.",
          },
        ]}
        onStartTour={startTour}
      />

      <Card>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="review-dish-name" className={labelClass}>
              Dish name
            </label>
            <input
              id="review-dish-name"
              type="text"
              value={recipe.dishName}
              onChange={(event) =>
                store.updateRecipe({ ...recipe, dishName: event.target.value })
              }
              className={cx(inputClass, 'mt-1.5 font-semibold')}
            />
          </div>
          <div>
            <span id="servings-label" className={labelClass}>
              Servings
            </span>
            <div
              className="mt-1.5 flex items-center gap-2"
              role="group"
              aria-labelledby="servings-label"
            >
              <button
                type="button"
                aria-label="Decrease servings"
                disabled={recipe.servings <= 1}
                onClick={() =>
                  store.updateRecipe({
                    ...recipe,
                    servings: Math.max(1, Math.floor(recipe.servings) - 1),
                  })
                }
                className={STEPPER_CLASS}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="w-16 sm:w-20">
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  aria-label="Servings"
                  value={recipe.servings}
                  onChange={(event) => {
                    const raw = event.target.value
                    if (raw.trim() === '') {
                      store.updateRecipe({ ...recipe, servings: 1 })
                      return
                    }
                    const parsed = Number(raw)
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      store.updateRecipe({ ...recipe, servings: Math.round(parsed) })
                    }
                  }}
                  className={cx(inputClass, 'text-center tabular-nums')}
                />
              </div>
              <button
                type="button"
                aria-label="Increase servings"
                onClick={() =>
                  store.updateRecipe({
                    ...recipe,
                    servings: Math.max(1, Math.floor(recipe.servings) + 1),
                  })
                }
                className={STEPPER_CLASS}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-subtle">
          <span className="badge3d inline-flex items-center rounded-full border border-line bg-mist px-2.5 py-1 text-[11px] font-semibold text-muted">
            Source: {sourceLabel(recipe.source)}
          </span>
          {recipe.estimated && (
            <span className="badge3d inline-flex items-center rounded-full border border-warn/30 bg-warn-bg px-2.5 py-1 text-[11px] font-semibold text-warn">
              Estimated recipe
            </span>
          )}
          <span>
            {ingredientCount} {pluralize(ingredientCount, 'ingredient')}
          </span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span>Nutrition is recalculated per serving as you edit.</span>
        </div>
      </Card>

      {hasPackaged && (
        <p className="mt-3 text-[12px] leading-relaxed text-subtle">
          Packaged product data: {OFF_ATTRIBUTION}{' '}
          <a
            href="https://world.openfoodfacts.org/terms-of-use"
            target="_blank"
            rel="noreferrer"
            className={inlineLinkClass}
          >
            Open Food Facts terms of use
          </a>
        </p>
      )}

      {recipe.uncertainties.length > 0 && (
        <Callout tone="warn" title="Check these uncertainties" className="mt-4">
          <ul className="list-disc space-y-1 pl-4">
            {recipe.uncertainties.map((uncertainty, index) => (
              <li key={`${uncertainty}-${index}`}>{uncertainty}</li>
            ))}
          </ul>
        </Callout>
      )}

      {errors.length > 0 && (
        <Callout tone="danger" title="Fix these before analyzing" className="mt-4">
          <ul className="list-disc space-y-1 pl-4">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Callout>
      )}

      {warnings.length > 0 && (
        <Callout tone="warn" title="Notes for analysis" className="mt-4">
          <ul className="list-disc space-y-1 pl-4">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Callout>
      )}

      {(unmatchedNames.length > 0 || lookupMessage) && (
        <Callout
          tone={unmatchedNames.length > 0 ? 'neutral' : 'ok'}
          title={
            unmatchedNames.length > 0
              ? `${unmatchedNames.length} ${pluralize(unmatchedNames.length, 'ingredient')} not in the local catalog`
              : 'Online lookup finished'
          }
          className="mt-4"
          action={
            unmatchedNames.length > 0 ? (
              <Button
                variant="secondary"
                icon={Search}
                disabled={lookingUp}
                onClick={handleOnlineLookup}
              >
                {lookingUp ? 'Looking up…' : 'Look up in USDA FDC'}
              </Button>
            ) : undefined
          }
        >
          <p>
            Online lookup sends only these ingredient names to the local server and checks USDA
            FoodData Central. Allergen data for online matches stays unverified — check the label.
          </p>
          {lookupMessage && <p className="mt-1">{lookupMessage}</p>}
        </Callout>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <datalist id="catalog-options">
            {data.catalog.map((item) => (
              <option key={item.id} value={item.name} />
            ))}
          </datalist>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Ingredients</h2>
            <p className="text-[12.5px] text-subtle tabular-nums">
              {ingredientCount} {pluralize(ingredientCount, 'ingredient')} · {unverifiedCount}{' '}
              unverified
            </p>
          </div>

          {ingredientCount === 0 ? (
            <Card className="mt-4 border-dashed">
              <p className="text-sm font-medium text-ink">No ingredients yet.</p>
              <p className={cx(helperClass, 'mt-1')}>
                Add an ingredient to analyze this recipe, or go back to load a demo recipe.
              </p>
              <Button variant="secondary" icon={Plus} className="mt-3" onClick={handleAdd}>
                Add ingredient
              </Button>
            </Card>
          ) : (
            <div className="mt-4 space-y-3">
              {recipe.ingredients.map((ingredient, index) => {
                const resolvedIngredient = resolved[index]
                if (!resolvedIngredient) return null
                const id = ingredient.id as string
                return (
                  <IngredientRow
                    key={id}
                    index={index}
                    ingredient={ingredient}
                    resolved={resolvedIngredient}
                    catalog={data.catalog}
                    onChange={(patch) =>
                      store.updateRecipe(updateIngredient(recipe, id, patch))
                    }
                    onRemove={() => store.updateRecipe(removeIngredient(recipe, id))}
                  />
                )
              })}
            </div>
          )}

          {ingredientCount > 0 && (
            <Button variant="secondary" icon={Plus} className="mt-3" onClick={handleAdd}>
              Add ingredient
            </Button>
          )}
        </div>

        <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
          <section className="card3d-dark on-dark rounded-card p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/55">
              Up next · Verdict
            </p>
            <h2 className="mt-2 text-[19px] font-semibold tracking-[-0.02em] text-white">
              Ready to analyze?
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-white/70">
              <span className="font-semibold text-white tabular-nums">{ingredientCount}</span>{' '}
              {pluralize(ingredientCount, 'ingredient')} ·{' '}
              <span className="font-semibold text-white tabular-nums">{unverifiedCount}</span>{' '}
              unverified
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-white/55">
              Unverified ingredients stay UNKNOWN — treat as may contain; check the label.
            </p>
            {errors.length > 0 && (
              <p className="mt-3 text-[12px] leading-relaxed text-danger-light">
                Fix the {errors.length} {pluralize(errors.length, 'item')} listed above to enable
                analysis.
              </p>
            )}
            <Button
              variant="inverse"
              className="mt-5 w-full"
              icon={ArrowRight}
              disabled={!canAnalyze}
              onClick={handleAnalyze}
              tourId="analyze"
            >
              Analyze household
            </Button>
            <p className="mt-2.5 text-[12px] leading-relaxed text-white/55">
              Runs locally with cached data — no network needed.
            </p>
          </section>
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 -mx-5 mt-6 border-t border-line bg-canvas/95 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-ink tabular-nums">
              {ingredientCount} {pluralize(ingredientCount, 'ingredient')} · {unverifiedCount}{' '}
              unverified
            </p>
            <p className="truncate text-[11.5px] text-subtle">
              Unverified rows stay UNKNOWN. Fix listed errors to continue.
            </p>
          </div>
          <Button
            icon={ArrowRight}
            disabled={!canAnalyze}
            onClick={handleAnalyze}
            className="w-full shrink-0 sm:w-auto"
            tourId="analyze"
          >
            Analyze household
          </Button>
        </div>
      </div>
    </div>
  )
}

export function ReviewScreen({ store }: { store: AppStore }) {
  if (!store.recipe) {
    return (
      <Card>
        <p className="text-sm font-medium text-ink">No recipe loaded yet.</p>
        <Button variant="secondary" className="mt-3" onClick={() => store.goTo('input')}>
          Back to Input
        </Button>
      </Card>
    )
  }
  return <ReviewContent store={store} recipe={store.recipe} />
}
