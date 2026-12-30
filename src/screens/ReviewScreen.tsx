import { useMemo } from 'react'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import type { Recipe } from '../../shared/types'
import { resolveRecipe } from '../../shared/catalog'
import { IngredientRow } from '../components/IngredientRow'
import {
  Button,
  Callout,
  Card,
  PageHeader,
  cx,
  helperClass,
  inputClass,
  labelClass,
} from '../components/ui'
import { pluralize, sourceLabel } from '../lib/format'
import {
  addIngredient,
  removeIngredient,
  updateIngredient,
  validateDraft,
} from '../lib/recipe'
import type { AppStore } from '../lib/store'

const STEPPER_CLASS =
  'inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line-strong bg-canvas text-ink transition-colors hover:bg-mist disabled:pointer-events-none disabled:opacity-40'

function ReviewContent({ store, recipe }: { store: AppStore; recipe: Recipe }) {
  const { data } = store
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

  const handleAdd = () => store.updateRecipe(addIngredient(recipe))

  const handleAnalyze = () => {
    store.analyze()
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 3 of 5"
        title="Check the ingredients"
        description="Every value is editable. Fix names, quantities, units, or catalog matches before analysis — nothing is analyzed until you press the button."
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
                className={cx(inputClass, 'w-20 text-center tabular-nums')}
              />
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
          <span className="inline-flex items-center rounded-full border border-line bg-mist px-2.5 py-1 text-[11px] font-semibold text-muted">
            Source: {sourceLabel(recipe.source)}
          </span>
          <span>
            {ingredientCount} {pluralize(ingredientCount, 'ingredient')}
          </span>
          <span aria-hidden="true">·</span>
          <span>Nutrition is recalculated per serving as you edit.</span>
        </div>
      </Card>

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

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <datalist id="catalog-options">
            {data.catalog.map((item) => (
              <option key={item.id} value={item.name} />
            ))}
          </datalist>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Ingredients</h2>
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
          <Card>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Ready to analyze?</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              <span className="font-medium text-ink tabular-nums">{ingredientCount}</span>{' '}
              {pluralize(ingredientCount, 'ingredient')} ·{' '}
              <span className="font-medium text-ink tabular-nums">{unverifiedCount}</span>{' '}
              unverified
            </p>
            <p className={cx(helperClass, 'mt-2')}>
              Unverified ingredients stay UNKNOWN — treat as may contain; check the label.
            </p>
            {errors.length > 0 && (
              <p className="mt-3 text-[12px] leading-relaxed text-danger">
                Fix the {errors.length} {pluralize(errors.length, 'item')} listed above to enable
                analysis.
              </p>
            )}
            <Button
              className="mt-4 w-full"
              icon={ArrowRight}
              disabled={!canAnalyze}
              onClick={handleAnalyze}
            >
              Analyze household
            </Button>
            <p className={cx(helperClass, 'mt-2')}>
              Runs locally with cached data — no network needed.
            </p>
          </Card>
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
