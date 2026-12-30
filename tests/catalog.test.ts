import { describe, expect, it } from 'vitest'
import {
  emptyNutrients,
  findCatalogItem,
  getPer100g,
  hasCompleteNutrition,
  normalizeName,
  resolveRecipe,
  scaleNutrients,
} from '../shared/catalog'
import type { OverrideEntry, RecipeIngredient } from '../shared/types'
import { buildTestData, complete, food, ingredient, item, recipe } from './helpers'

const data = buildTestData()

describe('normalizeName', () => {
  it('lowercases, strips punctuation, and collapses whitespace', () => {
    expect(normalizeName('  Whole-Milk, 3.25%  ')).toBe('whole milk 3 25')
    expect(normalizeName('Peanut   Butter!')).toBe('peanut butter')
  })
})

describe('findCatalogItem', () => {
  it('matches by catalog id, display name, synonym, and plural', () => {
    expect(findCatalogItem('milk', data.catalog)?.id).toBe('milk')
    expect(findCatalogItem('Whole milk', data.catalog)?.id).toBe('milk')
    expect(findCatalogItem('peanut butter', data.catalog)?.id).toBe('peanut_butter')
    expect(findCatalogItem('apples', data.catalog)?.id).toBe('apple')
    expect(findCatalogItem('large egg', data.catalog)?.id).toBe('egg')
  })

  it('normalizes punctuation and casing while matching', () => {
    expect(findCatalogItem('  OLIVE-OIL ', data.catalog)?.id).toBe('olive_oil')
  })

  it('returns null for unknown or empty names', () => {
    expect(findCatalogItem('curry paste', data.catalog)).toBeNull()
    expect(findCatalogItem('natural flavor', data.catalog)).toBeNull()
    expect(findCatalogItem('   ', data.catalog)).toBeNull()
  })
})

describe('getPer100g', () => {
  it('reads from the FDC cache by fdcId and includes the description as a note', () => {
    const result = getPer100g(data.catalog[0], data.fdcCache, {})
    expect(result?.source).toBe('fdc')
    expect(result?.per100g.energyKcal).toBe(60)
    expect(result?.note).toBe('Test food')
  })

  it('prefers an override over the FDC cache', () => {
    const overrides: Record<string, OverrideEntry> = {
      milk: {
        per100g: { energyKcal: 50, proteinG: 3, fatG: 2, carbsG: 5, sodiumMg: 30, totalSugarsG: 5 },
        source: 'Test label',
        note: 'reduced fat',
      },
    }
    const result = getPer100g(data.catalog[0], data.fdcCache, overrides)
    expect(result?.source).toBe('override')
    expect(result?.per100g.energyKcal).toBe(50)
    expect(result?.per100g.saturatedFatG).toBeNull()
    expect(result?.note).toBe('Test label — reduced fat')
  })

  it('returns null when neither cache nor override exists', () => {
    const orphan = item({ id: 'orphan', name: 'Orphan', fdcId: 999 })
    expect(getPer100g(orphan, data.fdcCache, {})).toBeNull()
  })
})

describe('hasCompleteNutrition', () => {
  it('accepts complete nutrients', () => {
    expect(hasCompleteNutrition(complete())).toBe(true)
  })

  it('rejects missing required fields', () => {
    expect(hasCompleteNutrition(complete({ sodiumMg: null }))).toBe(false)
    expect(hasCompleteNutrition(complete({ energyKcal: null }))).toBe(false)
    expect(hasCompleteNutrition(complete({ proteinG: null }))).toBe(false)
    expect(hasCompleteNutrition(complete({ totalSugarsG: null, addedSugarsG: null }))).toBe(false)
    expect(hasCompleteNutrition(null)).toBe(false)
  })

  it('accepts added sugars when total sugars is missing', () => {
    expect(hasCompleteNutrition(complete({ totalSugarsG: null, addedSugarsG: 0 }))).toBe(true)
  })
})

describe('scaleNutrients', () => {
  it('scales all non-null fields by grams / 100', () => {
    const base = complete({ energyKcal: 100, proteinG: 10, fatG: 5, sodiumMg: 200, totalSugarsG: 8 })
    const doubled = scaleNutrients(base, 200)
    expect(doubled.energyKcal).toBe(200)
    expect(doubled.proteinG).toBe(20)
    expect(doubled.sodiumMg).toBe(400)
    expect(doubled.totalSugarsG).toBe(16)
    const half = scaleNutrients(base, 50)
    expect(half.energyKcal).toBe(50)
    expect(half.fatG).toBe(2.5)
  })

  it('keeps null fields null', () => {
    const scaled = scaleNutrients(complete({ fiberG: null }), 150)
    expect(scaled.fiberG).toBeNull()
  })

  it('emptyNutrients returns all null fields', () => {
    const empty = emptyNutrients()
    expect(Object.values(empty).every((v) => v === null)).toBe(true)
  })
})

describe('resolveRecipe', () => {
  const resolve = (ingredients: RecipeIngredient[], overrides: Record<string, OverrideEntry> = {}) =>
    resolveRecipe(recipe(ingredients), data.catalog, data.fdcCache, overrides)

  it('resolves a matched ingredient with scaled nutrients and catalog source', () => {
    const [resolved] = resolve([ingredient('milk', 240, 'g')])
    expect(resolved.item?.id).toBe('milk')
    expect(resolved.grams).toBe(240)
    expect(resolved.nutrients?.energyKcal).toBeCloseTo(144, 5)
    expect(resolved.nutrients?.proteinG).toBeCloseTo(7.68, 5)
    expect(resolved.allergens).toEqual(['milk'])
    expect(resolved.resolution).toBe('catalog')
    expect(resolved.unresolved).toBe(false)
    expect(resolved.unresolvedReasons).toEqual([])
  })

  it('marks unmatched ingredients as unresolved', () => {
    const [resolved] = resolve([ingredient('curry paste', 1, 'tbsp')])
    expect(resolved.item).toBeNull()
    expect(resolved.resolution).toBe('unresolved')
    expect(resolved.unresolved).toBe(true)
    expect(resolved.unresolvedReasons).toContain('unmatched')
    expect(resolved.grams).toBeNull()
    expect(resolved.nutrients).toBeNull()
  })

  it('marks low-confidence ingredients as unresolved unless confirmed', () => {
    const [low] = resolve([ingredient('apple', 1, 'piece', { confidence: 0.6 })])
    expect(low.unresolved).toBe(true)
    expect(low.unresolvedReasons).toContain('low_confidence')
    expect(low.confidence).toBe(0.6)

    const [confirmed] = resolve([
      ingredient('apple', 1, 'piece', { confidence: 0.6, confirmed: true }),
    ])
    expect(confirmed.confidence).toBe(1)
    expect(confirmed.unresolved).toBe(false)
    expect(confirmed.unresolvedReasons).toEqual([])
  })

  it('treats confidence exactly at 0.7 as resolved', () => {
    const [resolved] = resolve([ingredient('apple', 1, 'piece', { confidence: 0.7 })])
    expect(resolved.unresolved).toBe(false)
  })

  it('marks ingredients with missing required nutrition as unresolved', () => {
    const [resolved] = resolve([ingredient('no sodium food', 100, 'g')])
    expect(resolved.item?.id).toBe('no_sodium_food')
    expect(resolved.grams).toBe(100)
    expect(resolved.unresolved).toBe(true)
    expect(resolved.unresolvedReasons).toContain('missing_nutrition')
  })

  it('marks ingredients with an unconvertible unit as unresolved', () => {
    const [resolved] = resolve([ingredient('mystery leaf', 1, 'cup')])
    expect(resolved.item?.id).toBe('mystery_leaf')
    expect(resolved.grams).toBeNull()
    expect(resolved.nutrients).toBeNull()
    expect(resolved.unresolved).toBe(true)
    expect(resolved.unresolvedReasons).toContain('unconvertible_unit')
  })

  it('honors a user-marked unresolved flag even when everything else matches', () => {
    const [resolved] = resolve([ingredient('apple', 1, 'piece', { unresolved: true })])
    expect(resolved.unresolved).toBe(true)
    expect(resolved.unresolvedReasons).toContain('user_marked')
  })

  it('honors an explicit catalogId override over the name', () => {
    const [resolved] = resolve([ingredient('dairy stuff', 100, 'g', { catalogId: 'milk' })])
    expect(resolved.item?.id).toBe('milk')
    expect(resolved.grams).toBe(100)
  })

  it('computes lactose grams and carries allergens and traces', () => {
    const [milk] = resolve([ingredient('milk', 100, 'g')])
    expect(milk.lactoseGPer100g).toBe(4.8)
    expect(milk.lactoseG).toBeCloseTo(4.8, 5)

    const [butter] = resolve([ingredient('butter', 14.2, 'g')])
    expect(butter.lactoseG).toBeCloseTo(0.0852, 5)

    const [ghee] = resolve([ingredient('ghee', 13.6, 'g')])
    expect(ghee.lactoseG).toBe(0)

    const [mix] = resolve([ingredient('trail mix', 30, 'g')])
    expect(mix.allergens).toEqual(['treenut'])
    expect(mix.traces).toEqual(['peanut'])
  })

  it('reports override resolution when an override entry is used', () => {
    const overrides: Record<string, OverrideEntry> = {
      apple: {
        per100g: { energyKcal: 50, proteinG: 0, fatG: 0, carbsG: 13, sodiumMg: 1, totalSugarsG: 10 },
        source: 'Test override',
      },
    }
    const [resolved] = resolve([ingredient('apple', 100, 'g')], overrides)
    expect(resolved.resolution).toBe('override')
    expect(resolved.resolutionNote).toBe('Test override')
    expect(resolved.nutrients?.energyKcal).toBe(50)
  })

  it('assigns stable ids when ingredients lack one', () => {
    const [first, second] = resolve([ingredient('apple', 1, 'piece'), ingredient('milk', 100, 'g')])
    expect(first.id).toBe('ing-1')
    expect(second.id).toBe('ing-2')
  })
})

describe('buildTestData sanity', () => {
  it('fixture foods are complete', () => {
    expect(hasCompleteNutrition(food(1, { energyKcal: 60 }).per100g)).toBe(true)
  })
})
