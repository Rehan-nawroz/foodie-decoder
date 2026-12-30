import { describe, expect, it } from 'vitest'
import type { Recipe, RecipeIngredient, SwapSuggestion } from '../shared/types'
import {
  addIngredient,
  applySwap,
  blankIngredient,
  blankRecipe,
  recipeFromText,
  removeIngredient,
  updateIngredient,
  validateDraft,
  withIngredientIds,
} from '../src/lib/recipe'

function ing(overrides: Partial<RecipeIngredient> = {}): RecipeIngredient {
  return {
    id: 'ing-1',
    raw: '1 cup milk',
    name: 'milk',
    qty: 1,
    unit: 'cup',
    confidence: 0.95,
    ...overrides,
  }
}

function recipe(ingredients: RecipeIngredient[], overrides: Partial<Recipe> = {}): Recipe {
  return {
    dishName: 'Test dish',
    servings: 4,
    ingredients,
    uncertainties: [],
    source: 'manual',
    ...overrides,
  }
}

function suggestion(overrides: Partial<SwapSuggestion> = {}): SwapSuggestion {
  return {
    ruleId: 'butter_to_olive_oil',
    ingredientId: 'ing-1',
    ingredientName: 'butter',
    label: 'Swap butter → olive oil',
    note: 'Use ~0.8 tbsp oil per 1 tbsp butter.',
    qtyFactor: 0.8,
    fromCatalogId: 'butter',
    toCatalogId: 'olive_oil',
    toName: 'Olive oil',
    removes: ['milk'],
    adds: [],
    oldCostUsd: 0.1,
    newCostUsd: 0.09,
    costDeltaUsd: -0.01,
    status: 'recommended',
    ...overrides,
  }
}

describe('recipe draft helpers', () => {
  it('creates blank ingredients and blank recipes', () => {
    expect(blankIngredient('ing-1')).toEqual({
      id: 'ing-1',
      raw: '',
      name: '',
      qty: null,
      unit: 'piece',
      confidence: 1,
    })
    const blank = blankRecipe()
    expect(blank.dishName).toBe('Untitled recipe')
    expect(blank.servings).toBe(1)
    expect(blank.ingredients).toHaveLength(1)
    expect(blank.ingredients[0].name).toBe('')
    expect(blank.source).toBe('manual')
    expect(blank.uncertainties).toEqual([])
  })

  it('assigns missing ingredient ids while preserving existing ones', () => {
    const result = withIngredientIds(
      recipe([
        ing({ id: 'custom-id' }),
        ing({ id: undefined }),
        ing({ id: undefined }),
      ]),
    )
    expect(result.ingredients.map((i) => i.id)).toEqual(['custom-id', 'ing-2', 'ing-3'])
    expect(result.uncertainties).toEqual([])
  })

  it('parses pasted text into a paste-source recipe draft', () => {
    const parsed = recipeFromText('1 cup whole milk\n2 tbsp sugar\n1/2 tsp salt')
    expect(parsed.source).toBe('paste')
    expect(parsed.dishName).toBe('Pasted recipe')
    expect(parsed.ingredients).toHaveLength(3)
    expect(parsed.ingredients.map((i) => i.id)).toEqual(['ing-1', 'ing-2', 'ing-3'])
    expect(parsed.ingredients[0].name).toBe('whole milk')
    expect(parsed.ingredients[0].unit).toBe('cup')
    expect(parsed.ingredients[1].qty).toBe(2)
    expect(parsed.ingredients[2].qty).toBe(0.5)
    expect(parsed.uncertainties.length).toBeGreaterThan(0)
  })

  it('accepts a custom dish name when parsing pasted text', () => {
    const parsed = recipeFromText('1 cup milk', 'My recipe')
    expect(parsed.dishName).toBe('My recipe')
  })

  it('adds, updates, and removes ingredients immutably', () => {
    const start = recipe([ing({ id: 'ing-1' })])
    const added = addIngredient(start)
    expect(added.ingredients).toHaveLength(2)
    expect(added.ingredients[1].id).toBe('ing-2')
    expect(added.ingredients[1].name).toBe('')
    expect(start.ingredients).toHaveLength(1)

    const updated = updateIngredient(added, 'ing-2', { name: 'sugar', qty: 2, unit: 'tbsp' })
    expect(updated.ingredients[1]).toMatchObject({ name: 'sugar', qty: 2, unit: 'tbsp' })
    expect(updated.ingredients[0]).toEqual(added.ingredients[0])

    const removed = removeIngredient(updated, 'ing-1')
    expect(removed.ingredients).toHaveLength(1)
    expect(removed.ingredients[0].id).toBe('ing-2')
    expect(updated.ingredients).toHaveLength(2)
  })

  it('avoids id collisions when adding ingredients', () => {
    const start = recipe([ing({ id: 'ing-2' })])
    const added = addIngredient(start)
    expect(added.ingredients[1].id).toBe('ing-3')
    const again = addIngredient(added)
    expect(again.ingredients[2].id).toBe('ing-4')
    expect(new Set(again.ingredients.map((i) => i.id)).size).toBe(3)
  })

  it('applies a swap to the targeted ingredient only', () => {
    const start = recipe([
      ing({ id: 'ing-1', raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', catalogId: 'butter' }),
      ing({ id: 'ing-2', raw: '1 cup milk', name: 'milk', qty: 1, unit: 'cup', catalogId: 'milk_whole' }),
    ])
    const result = applySwap(start, suggestion())
    const swapped = result.ingredients[0]
    expect(swapped.name).toBe('Olive oil')
    expect(swapped.qty).toBeCloseTo(1.6, 6)
    expect(swapped.catalogId).toBe('olive_oil')
    expect(swapped.confidence).toBe(1)
    expect(swapped.confirmed).toBe(true)
    expect(swapped.unresolved).toBe(false)
    expect(swapped.raw).toBe('1.6 tbsp olive oil')
    expect(result.ingredients[1]).toEqual(start.ingredients[1])
    expect(start.ingredients[0].name).toBe('butter')
  })

  it('keeps a null quantity when applying a swap to a vague row', () => {
    const start = recipe([ing({ id: 'ing-1', raw: 'salt to taste', name: 'salt', qty: null, unit: 'to_taste', catalogId: 'salt' })])
    const result = applySwap(start, suggestion({ toName: 'Dried herbs', toCatalogId: 'dried_herbs', qtyFactor: 1 }))
    expect(result.ingredients[0].qty).toBeNull()
    expect(result.ingredients[0].raw).toBe('dried herbs')
    expect(result.ingredients[0].name).toBe('Dried herbs')
  })
})

describe('validateDraft', () => {
  it('accepts a complete draft with no errors or warnings', () => {
    expect(validateDraft(recipe([ing()]))).toEqual({ errors: [], warnings: [] })
  })

  it('requires at least one ingredient', () => {
    const result = validateDraft(recipe([]))
    expect(result.errors).toContain('Add at least one ingredient.')
  })

  it('requires servings of at least 1', () => {
    expect(validateDraft(recipe([ing()], { servings: 0 })).errors).toContain(
      'Servings must be at least 1.',
    )
    expect(validateDraft(recipe([ing()], { servings: -2 })).errors).toContain(
      'Servings must be at least 1.',
    )
  })

  it('requires a non-empty ingredient name', () => {
    expect(validateDraft(recipe([ing({ name: '' })])).errors).toContain(
      'Ingredient 1 needs a name.',
    )
    expect(validateDraft(recipe([ing({ name: '   ' })])).errors).toContain(
      'Ingredient 1 needs a name.',
    )
  })

  it('requires a positive quantity when a quantity is given', () => {
    expect(validateDraft(recipe([ing({ qty: 0 })])).errors).toContain(
      'Ingredient 1 needs a quantity greater than 0.',
    )
    expect(validateDraft(recipe([ing({ qty: -1 })])).errors).toContain(
      'Ingredient 1 needs a quantity greater than 0.',
    )
  })

  it('warns when a non-vague unit has no quantity', () => {
    const result = validateDraft(recipe([ing({ qty: null, unit: 'cup' })]))
    expect(result.errors).toEqual([])
    expect(result.warnings).toContain('Ingredient 1 has no quantity — it will stay UNKNOWN.')
  })

  it('does not warn for vague units without a quantity', () => {
    for (const unit of ['pinch', 'splash', 'to_taste'] as const) {
      const result = validateDraft(recipe([ing({ qty: null, unit })]))
      expect(result.errors).toEqual([])
      expect(result.warnings).toEqual([])
    }
  })

  it('requires confirmation for confidence below 0.5', () => {
    const result = validateDraft(recipe([ing({ confidence: 0.4 })]))
    expect(result.errors).toContain('Ingredient 1 is low confidence — confirm it before analyzing.')
    const confirmed = validateDraft(recipe([ing({ confidence: 0.4, confirmed: true })]))
    expect(confirmed.errors).toEqual([])
    expect(confirmed.warnings).toEqual([])
  })

  it('warns for unconfirmed confidence between 0.5 and 0.7 and clears it on confirm', () => {
    const result = validateDraft(recipe([ing({ confidence: 0.6 })]))
    expect(result.errors).toEqual([])
    expect(result.warnings).toContain(
      'Ingredient 1 is low confidence — it will stay UNKNOWN unless you confirm it.',
    )
    const confirmed = validateDraft(recipe([ing({ confidence: 0.6, confirmed: true })]))
    expect(confirmed.errors).toEqual([])
    expect(confirmed.warnings).toEqual([])
  })

  it('treats confidence 0.7 and above as verified', () => {
    const result = validateDraft(recipe([ing({ confidence: 0.7 })]))
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
  })
})
