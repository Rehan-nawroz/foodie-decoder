import type { Recipe, RecipeIngredient, SwapSuggestion } from '../../shared/types'
import { parseRecipeText } from '../../shared/parse'
import { formatNumber, UNIT_LABELS } from './format'

export function blankIngredient(id: string): RecipeIngredient {
  return { id, raw: '', name: '', qty: null, unit: 'piece', confidence: 1 }
}

export function withIngredientIds(recipe: Recipe): Recipe {
  return {
    ...recipe,
    uncertainties: recipe.uncertainties ?? [],
    ingredients: recipe.ingredients.map((ing, index) => ({
      ...ing,
      id: ing.id ?? `ing-${index + 1}`,
    })),
  }
}

export function blankRecipe(dishName = 'Untitled recipe'): Recipe {
  return {
    dishName,
    servings: 1,
    ingredients: [blankIngredient('ing-1')],
    uncertainties: [],
    source: 'manual',
  }
}

export function recipeFromText(text: string, dishName = 'Pasted recipe'): Recipe {
  const parsed = parseRecipeText(text, dishName)
  return withIngredientIds({ ...parsed, source: 'paste' })
}

function nextIngredientId(recipe: Recipe): string {
  let n = recipe.ingredients.length + 1
  let id = `ing-${n}`
  while (recipe.ingredients.some((ing) => ing.id === id)) {
    n += 1
    id = `ing-${n}`
  }
  return id
}

export function addIngredient(recipe: Recipe): Recipe {
  return {
    ...recipe,
    ingredients: [...recipe.ingredients, blankIngredient(nextIngredientId(recipe))],
  }
}

export function updateIngredient(
  recipe: Recipe,
  id: string,
  patch: Partial<RecipeIngredient>,
): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((ing) => (ing.id === id ? { ...ing, ...patch } : ing)),
  }
}

export function removeIngredient(recipe: Recipe, id: string): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.filter((ing) => ing.id !== id),
  }
}

export function applySwap(recipe: Recipe, suggestion: SwapSuggestion): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((ing) => {
      if (ing.id !== suggestion.ingredientId) return ing
      const qty = ing.qty !== null ? ing.qty * suggestion.qtyFactor : null
      const raw =
        qty !== null
          ? `${formatNumber(qty, 2)} ${UNIT_LABELS[ing.unit]} ${suggestion.toName.toLowerCase()}`
          : suggestion.toName.toLowerCase()
      return {
        ...ing,
        raw,
        name: suggestion.toName,
        qty,
        catalogId: suggestion.toCatalogId,
        confidence: 1,
        confirmed: true,
        unresolved: false,
      }
    }),
  }
}

export interface DraftValidation {
  errors: string[]
  warnings: string[]
}

const VAGUE_UNITS = ['pinch', 'splash', 'to_taste']

export function validateDraft(recipe: Recipe): DraftValidation {
  const errors: string[] = []
  const warnings: string[] = []

  if (recipe.ingredients.length === 0) errors.push('Add at least one ingredient.')
  if (!Number.isFinite(recipe.servings) || recipe.servings < 1) {
    errors.push('Servings must be at least 1.')
  }

  recipe.ingredients.forEach((ing, index) => {
    const label = `Ingredient ${index + 1}`
    if (!ing.name || !ing.name.trim()) errors.push(`${label} needs a name.`)
    if (ing.qty !== null && (!Number.isFinite(ing.qty) || ing.qty <= 0)) {
      errors.push(`${label} needs a quantity greater than 0.`)
    }
    if (ing.qty === null && !VAGUE_UNITS.includes(ing.unit)) {
      warnings.push(`${label} has no quantity — it will stay UNKNOWN.`)
    }
    if (ing.confirmed !== true && ing.confidence < 0.5) {
      errors.push(`${label} is low confidence — confirm it before analyzing.`)
    } else if (ing.confirmed !== true && ing.confidence < 0.7) {
      warnings.push(`${label} is low confidence — it will stay UNKNOWN unless you confirm it.`)
    }
  })

  return { errors, warnings }
}
