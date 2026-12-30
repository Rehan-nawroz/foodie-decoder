import { describe, expect, it } from 'vitest'
import { analyzeRecipe } from '../shared/engine'
import { loadDefaultData } from '../shared/data'
import type {
  CatalogItem,
  Household,
  NutrientValues,
  OverrideEntry,
  Recipe,
} from '../shared/types'

const CLEAN_NUTRIENTS: NutrientValues = {
  energyKcal: 100,
  proteinG: 2,
  fatG: 2,
  saturatedFatG: 0,
  carbsG: 10,
  fiberG: 1,
  sodiumMg: 50,
  totalSugarsG: 5,
  addedSugarsG: 0,
}

function packagedAnalysis(options: {
  item: CatalogItem
  override: OverrideEntry
  household: Household
  recipeName?: string
}) {
  const data = loadDefaultData()
  const name = options.recipeName ?? options.item.name
  const recipe: Recipe = {
    dishName: name,
    servings: 1,
    estimated: false,
    source: 'barcode',
    uncertainties: [],
    ingredients: [
      {
        id: 'ing-1',
        raw: `100 g ${name}`,
        name,
        qty: 100,
        unit: 'g',
        confidence: 1,
        catalogId: options.item.id,
        source: 'packaged',
      },
    ],
  }
  return analyzeRecipe({
    recipe,
    household: options.household,
    catalog: [...data.catalog, options.item],
    fdcCache: data.fdcCache,
    overrides: { ...data.overrides, [options.item.id]: options.override },
    prices: data.prices,
    swaps: data.swaps,
  })
}

const unknownAllergenItem: CatalogItem = {
  id: 'off-unknown-test',
  name: 'Mystery Snack',
  synonyms: [],
  allergens: [],
  allergensUnknown: true,
  origin: 'off',
  notes: 'Open Food Facts barcode 12345678',
}

const unknownAllergenOverride: OverrideEntry = {
  per100g: CLEAN_NUTRIENTS,
  source: 'Open Food Facts contributors',
  note: 'Packaged product barcode 12345678',
}

describe('packaged products with missing allergen tags', () => {
  const household: Household = {
    weeklyBudgetUsd: 80,
    members: [
      { id: 'milk-allergy', name: 'Ayesha', age: 12, allergies: ['milk'], conditions: [] },
      { id: 'no-allergy', name: 'Alina', age: 38, allergies: [], conditions: [] },
    ],
  }

  it('marks an allergy member UNKNOWN with an explicit missing-allergen reason', () => {
    const result = packagedAnalysis({
      item: unknownAllergenItem,
      override: unknownAllergenOverride,
      household,
    })
    const allergyMember = result.perMember.find((member) => member.memberId === 'milk-allergy')
    expect(allergyMember?.status).toBe('UNKNOWN')
    const flag = allergyMember?.flags.find((entry) => entry.kind === 'unknown')
    expect(flag).toBeDefined()
    expect(flag?.reason).toContain('Allergen data is missing for "Mystery Snack"')
    expect(flag?.reason).toContain('treat as may contain')
    expect(flag?.reason).toContain('check the label')
    expect(allergyMember?.flags.some((entry) => entry.status === 'DANGER')).toBe(false)
  })

  it('does not block a member with no allergies from an OK verdict', () => {
    const result = packagedAnalysis({
      item: unknownAllergenItem,
      override: unknownAllergenOverride,
      household,
    })
    const noAllergyMember = result.perMember.find((member) => member.memberId === 'no-allergy')
    expect(noAllergyMember?.status).toBe('OK')
    expect(noAllergyMember?.flags.some((entry) => entry.kind === 'unknown')).toBe(false)
  })

  it('resolves the packaged ingredient through the synthetic override and reports cost', () => {
    const result = packagedAnalysis({
      item: unknownAllergenItem,
      override: unknownAllergenOverride,
      household,
    })
    expect(result.unresolvedCount).toBe(0)
    const resolved = result.resolved[0]
    expect(resolved.item?.id).toBe('off-unknown-test')
    expect(resolved.resolution).toBe('override')
    expect(resolved.grams).toBe(100)
    expect(result.perServing.energyKcal).toBe(100)
    expect(result.perServing.proteinG).toBe(2)
    expect(result.perServing.sodiumMg).toBe(50)
  })
})

describe('packaged products with listed allergens and traces', () => {
  const item: CatalogItem = {
    id: 'off-nutella-test',
    name: 'Hazelnut Spread',
    synonyms: [],
    allergens: ['milk', 'treenut', 'soy'],
    mayContain: ['peanut'],
    allergensUnknown: false,
    origin: 'off',
  }
  const override: OverrideEntry = {
    per100g: {
      ...CLEAN_NUTRIENTS,
      energyKcal: 539,
      proteinG: 6.3,
      fatG: 30.9,
      saturatedFatG: 10.6,
      carbsG: 57.5,
      fiberG: 0,
      sodiumMg: 42.8,
      totalSugarsG: 56.3,
      addedSugarsG: 52.13,
    },
    source: 'Open Food Facts contributors',
  }
  const household: Household = {
    weeklyBudgetUsd: 80,
    members: [
      { id: 'milk-allergy', name: 'Ayesha', age: 12, allergies: ['milk'], conditions: [] },
      { id: 'peanut-allergy', name: 'Zara', age: 9, allergies: ['peanut'], conditions: [] },
      { id: 'no-allergy', name: 'Alina', age: 38, allergies: [], conditions: [] },
    ],
  }

  it('flags a milk allergy as DANGER and a peanut allergy as CAUTION for traces', () => {
    const result = packagedAnalysis({
      item,
      override,
      household,
      recipeName: 'Hazelnut Spread',
    })
    const milkMember = result.perMember.find((member) => member.memberId === 'milk-allergy')
    expect(milkMember?.status).toBe('DANGER')
    expect(milkMember?.flags.some((flag) => flag.kind === 'allergy' && flag.allergen === 'milk')).toBe(
      true,
    )

    const peanutMember = result.perMember.find((member) => member.memberId === 'peanut-allergy')
    expect(peanutMember?.status).toBe('CAUTION')
    const traceFlag = peanutMember?.flags.find((flag) => flag.kind === 'traces')
    expect(traceFlag?.allergen).toBe('peanut')
    expect(traceFlag?.reason.toLowerCase()).toContain('may contain')

    const noAllergyMember = result.perMember.find((member) => member.memberId === 'no-allergy')
    expect(noAllergyMember?.status).toBe('OK')
    expect(noAllergyMember?.flags).toEqual([])
  })

  it('does not apply the missing-allergen rule when tags are present', () => {
    const result = packagedAnalysis({
      item,
      override,
      household,
      recipeName: 'Hazelnut Spread',
    })
    for (const member of result.perMember) {
      expect(member.flags.some((flag) => flag.reason.includes('Allergen data is missing'))).toBe(
        false,
      )
    }
  })
})
