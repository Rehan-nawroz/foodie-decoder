import { describe, expect, it } from 'vitest'
import { suggestSwaps } from '../shared/swaps'
import { resolveRecipe } from '../shared/catalog'
import { costFromGrams } from '../shared/cost'
import { convertToGrams } from '../shared/units'
import { loadDefaultData } from '../shared/data'
import type { Household, RecipeIngredient, SwapSuggestion } from '../shared/types'
import { buildTestData, household, ingredient, member, recipe } from './helpers'

const data = buildTestData()

function swapsFor(ingredients: RecipeIngredient[], h: Household, servings = 1): SwapSuggestion[] {
  const resolved = resolveRecipe(recipe(ingredients, servings), data.catalog, data.fdcCache, data.overrides)
  return suggestSwaps(resolved, h, data.catalog, data.prices, data.swaps)
}

const plain = household([member('m1', 'Rohan')])

describe('suggestSwaps', () => {
  it('returns nothing for ingredients with no matching rules', () => {
    expect(swapsFor([ingredient('apple', 1, 'piece')], plain)).toEqual([])
  })

  it('suggests multiple alternatives for the same ingredient', () => {
    const swaps = swapsFor([ingredient('butter', 1, 'tbsp')], plain)
    expect(swaps.map((s) => s.ruleId).sort()).toEqual([
      'butter_to_olive_oil',
      'butter_to_vegetable_oil',
    ])
    expect(swaps.every((s) => s.status === 'recommended')).toBe(true)
    expect(swaps.every((s) => s.ingredientName === 'butter')).toBe(true)
  })

  it('sorts cost-saving swaps ahead of cost-increasing swaps', () => {
    const swaps = swapsFor([ingredient('butter', 1, 'tbsp')], plain)
    const olive = swaps.find((s) => s.ruleId === 'butter_to_olive_oil')!
    const veg = swaps.find((s) => s.ruleId === 'butter_to_vegetable_oil')!
    expect(olive.costDeltaUsd).toBeGreaterThan(0)
    expect(veg.costDeltaUsd).toBeLessThan(0)
    expect(swaps[0].ruleId).toBe('butter_to_vegetable_oil')
  })

  it('sorts allergen-removing swaps for a flagged member first, then cost-saving', () => {
    const h = household([member('m1', 'Ayesha', ['milk'])])
    const swaps = swapsFor([ingredient('sugar', 1, 'tbsp'), ingredient('butter', 1, 'tbsp')], h)
    const sugarIndex = swaps.findIndex((s) => s.ruleId === 'sugar_halve')
    const butterIndices = swaps
      .map((s, index) => ({ s, index }))
      .filter(({ s }) => s.ruleId.startsWith('butter_'))
      .map(({ index }) => index)
    expect(butterIndices).toHaveLength(2)
    expect(Math.max(...butterIndices)).toBeLessThan(sugarIndex)
    for (const index of butterIndices) {
      expect(swaps[index].removes).toContain('milk')
    }
  })

  it('places blocked suggestions after all recommended ones', () => {
    const h = household([member('m1', 'Rohan', ['soy'])])
    const swaps = swapsFor([ingredient('milk', 1, 'cup'), ingredient('butter', 1, 'tbsp')], h)
    const blockedIndex = swaps.findIndex((s) => s.status === 'blocked')
    expect(blockedIndex).toBeGreaterThan(-1)
    expect(swaps.slice(blockedIndex).every((s) => s.status === 'blocked')).toBe(true)
    expect(swaps.slice(0, blockedIndex).every((s) => s.status === 'recommended')).toBe(true)
  })

  it('blocks a swap that adds an allergen present in the household', () => {
    const h = household([member('m1', 'Rohan', ['soy']), member('m2', 'Ayesha', ['milk'])])
    const swaps = swapsFor([ingredient('milk', 1, 'cup')], h)
    const soyMilk = swaps.find((s) => s.ruleId === 'milk_to_soy_milk')!
    expect(soyMilk.status).toBe('blocked')
    expect(soyMilk.blockedReason).toBe('Not suitable — adds soy (Rohan has a soy allergy)')
    expect(swaps.find((s) => s.ruleId === 'milk_to_oat_milk')?.status).toBe('recommended')
  })

  it('blocks coconut milk for a tree-nut allergy and allows it otherwise', () => {
    const safeHousehold = swapsFor([ingredient('heavy cream', 1, 'cup')], plain)
    const coconut = safeHousehold.find((s) => s.ruleId === 'heavy_cream_to_coconut_milk')!
    expect(coconut.status).toBe('recommended')
    expect(coconut.adds).toEqual(['treenut'])

    const treeNut = household([member('m1', 'Ayesha', ['treenut'])])
    const blocked = swapsFor([ingredient('heavy cream', 1, 'cup')], treeNut)
    const blockedCoconut = blocked.find((s) => s.ruleId === 'heavy_cream_to_coconut_milk')!
    expect(blockedCoconut.status).toBe('blocked')
    expect(blockedCoconut.blockedReason).toContain('adds treenut')
    expect(blockedCoconut.blockedReason).toContain('Ayesha has a treenut allergy')
  })

  it('omits condition-restricted swaps when nobody has the condition', () => {
    const swaps = swapsFor([ingredient('milk', 1, 'cup')], household([member('m1', 'Ayesha', ['milk'])]))
    expect(swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')).toBeUndefined()
  })

  it('offers a condition-restricted swap when the condition is present', () => {
    const h = household([member('m1', 'Sana', [], ['lactose_intolerance'])])
    const swaps = swapsFor([ingredient('milk', 1, 'cup')], h)
    const lactoseFree = swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')!
    expect(lactoseFree.status).toBe('recommended')
    expect(lactoseFree.removes).toEqual(['lactose'])
    expect(lactoseFree.toCatalogId).toBe('lactose_free_milk')
  })

  it('blocks a condition-restricted swap when a member has a conflicting allergy', () => {
    const h = household([
      member('m1', 'Sana', [], ['lactose_intolerance']),
      member('m2', 'Ayesha', ['milk']),
    ])
    const swaps = swapsFor([ingredient('milk', 1, 'cup')], h)
    const lactoseFree = swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')!
    expect(lactoseFree.status).toBe('blocked')
    expect(lactoseFree.blockedReason).toBe(
      'Not suitable — still contains milk (Ayesha has a milk allergy)',
    )
  })

  it('computes cost deltas from the price table with qtyFactor applied', () => {
    const butter = data.catalog.find((c) => c.id === 'butter')!
    const oliveOil = data.catalog.find((c) => c.id === 'olive_oil')!
    const swaps = swapsFor([ingredient('butter', 1, 'tbsp')], plain)
    const olive = swaps.find((s) => s.ruleId === 'butter_to_olive_oil')!

    const oldGrams = convertToGrams(1, 'tbsp', butter)!
    const newGrams = convertToGrams(0.8, 'tbsp', oliveOil)!
    expect(olive.qtyFactor).toBe(0.8)
    expect(olive.oldCostUsd).toBeCloseTo(costFromGrams(butter, oldGrams, data.prices)!, 6)
    expect(olive.newCostUsd).toBeCloseTo(costFromGrams(oliveOil, newGrams, data.prices)!, 6)
    expect(olive.costDeltaUsd).toBeCloseTo(olive.newCostUsd! - olive.oldCostUsd!, 6)
  })

  it('computes a cost delta for a volume-priced swap (soy sauce → coconut aminos)', () => {
    const soy = data.catalog.find((c) => c.id === 'soy_sauce')!
    const aminos = data.catalog.find((c) => c.id === 'coconut_aminos')!
    const swaps = swapsFor([ingredient('soy sauce', 1, 'tbsp')], plain)
    const swap = swaps.find((s) => s.ruleId === 'soy_sauce_to_coconut_aminos')!
    expect(swap.status).toBe('recommended')
    expect(swap.removes).toEqual(['soy', 'wheat', 'gluten'])
    expect(swap.adds).toEqual([])

    const oldGrams = convertToGrams(1, 'tbsp', soy)!
    const newGrams = convertToGrams(1, 'tbsp', aminos)!
    expect(oldGrams).toBe(18)
    expect(newGrams).toBe(18)
    const expectedOld = (18 / 1.1) * 0.008
    const expectedNew = (18 / 1.1) * 0.02
    expect(swap.oldCostUsd).toBeCloseTo(expectedOld, 6)
    expect(swap.newCostUsd).toBeCloseTo(expectedNew, 6)
    expect(swap.costDeltaUsd).toBeCloseTo(expectedNew - expectedOld, 6)
    expect(swap.costDeltaUsd).toBeGreaterThan(0)
  })

  it('shows a positive cost delta for swapping $0 pantry salt for dried herbs', () => {
    const swaps = swapsFor([ingredient('salt', 1, 'tsp')], plain)
    const saltSwap = swaps.find((s) => s.ruleId === 'salt_to_dried_herbs')!
    expect(saltSwap.oldCostUsd).toBe(0)
    expect(saltSwap.newCostUsd).toBeCloseTo(0.05, 6)
    expect(saltSwap.costDeltaUsd).toBeCloseTo(0.05, 6)
    expect(saltSwap.removes).toEqual([])
    expect(saltSwap.adds).toEqual([])
    expect(saltSwap.note).toContain('sodium')
  })

  it('halves the sugar quantity with a negative delta', () => {
    const swaps = swapsFor([ingredient('sugar', 1, 'tbsp')], plain)
    const halve = swaps.find((s) => s.ruleId === 'sugar_halve')!
    expect(halve.qtyFactor).toBe(0.5)
    expect(halve.fromCatalogId).toBe('sugar')
    expect(halve.toCatalogId).toBe('sugar')
    expect(halve.costDeltaUsd).toBeCloseTo(-0.0126, 6)
  })

  it('suggests sesame-removing swaps for hummus and tahini', () => {
    const h = household([member('m1', 'Ayesha', ['sesame'])])
    const hummusSwaps = swapsFor([ingredient('hummus', 2, 'tbsp')], h)
    const hummus = hummusSwaps.find((s) => s.ruleId === 'hummus_to_white_beans')!
    expect(hummus.status).toBe('recommended')
    expect(hummus.removes).toEqual(['sesame'])
    expect(hummus.toCatalogId).toBe('white_beans')

    const tahiniSwaps = swapsFor([ingredient('tahini', 1, 'tbsp')], h)
    const tahini = tahiniSwaps.find((s) => s.ruleId === 'tahini_to_sunflower_seed_butter')!
    expect(tahini.status).toBe('recommended')
    expect(tahini.removes).toEqual(['sesame'])
  })

  it('suggests peanut-removing swaps for peanut butter and peanuts', () => {
    const h = household([member('m1', 'Rohan', ['peanut'])])
    const pb = swapsFor([ingredient('peanut butter', 2, 'tbsp')], h).find(
      (s) => s.ruleId === 'peanut_butter_to_sunflower_seed_butter',
    )!
    expect(pb.status).toBe('recommended')
    expect(pb.removes).toEqual(['peanut'])
    expect(pb.adds).toEqual([])

    const peanuts = swapsFor([ingredient('peanuts', 30, 'g')], h).find(
      (s) => s.ruleId === 'peanuts_to_chickpeas',
    )!
    expect(peanuts.status).toBe('recommended')
    expect(peanuts.toCatalogId).toBe('chickpeas')
  })

  it('suggests gluten-removing pasta swap', () => {
    const h = household([member('m1', 'Ayesha', ['gluten'])])
    const swap = swapsFor([ingredient('pasta', 200, 'g')], h).find(
      (s) => s.ruleId === 'pasta_to_gluten_free_pasta',
    )!
    expect(swap.status).toBe('recommended')
    expect(swap.removes).toEqual(['wheat', 'gluten'])
    expect(swap.costDeltaUsd).toBeGreaterThan(0)
  })

  it('blocks oat milk for a gluten allergy because it may contain gluten', () => {
    const plainMilk = swapsFor([ingredient('milk', 1, 'cup')], plain)
    const oatForPlain = plainMilk.find((s) => s.ruleId === 'milk_to_oat_milk')!
    expect(oatForPlain.status).toBe('recommended')
    expect(oatForPlain.adds).toEqual([])

    const glutenHousehold = household([member('m1', 'Zara', ['gluten'])])
    const glutenMilk = swapsFor([ingredient('milk', 1, 'cup')], glutenHousehold)
    const oatBlocked = glutenMilk.find((s) => s.ruleId === 'milk_to_oat_milk')!
    expect(oatBlocked.status).toBe('blocked')
    expect(oatBlocked.blockedReason).toBe(
      'Not suitable — may contain gluten (Zara has a gluten allergy)',
    )
    const lactoseFree = glutenMilk.find((s) => s.ruleId === 'milk_to_lactose_free_milk')
    expect(lactoseFree).toBeUndefined()
  })

  it('keeps soy in low-sodium soy sauce and tamari blocked for soy and gluten allergies', () => {
    const defaults = loadDefaultData()
    const soyHousehold = household([member('m1', 'Ayesha', ['soy'])])
    const resolved = resolveRecipe(
      recipe([ingredient('soy sauce', 1, 'tbsp')]),
      defaults.catalog,
      defaults.fdcCache,
      defaults.overrides,
    )
    const soySwaps = suggestSwaps(
      resolved,
      soyHousehold,
      defaults.catalog,
      defaults.prices,
      defaults.swaps,
    )
    const lowSodium = soySwaps.find((s) => s.ruleId === 'soy_sauce_to_low_sodium_soy_sauce')!
    expect(lowSodium.status).toBe('blocked')
    expect(lowSodium.blockedReason).toBe(
      'Not suitable — still contains soy (Ayesha has a soy allergy)',
    )
    const tamari = soySwaps.find((s) => s.ruleId === 'soy_sauce_to_tamari')!
    expect(tamari.status).toBe('blocked')
    expect(tamari.blockedReason).toBe(
      'Not suitable — still contains soy (Ayesha has a soy allergy)',
    )
    const aminos = soySwaps.find((s) => s.ruleId === 'soy_sauce_to_coconut_aminos')!
    expect(aminos.status).toBe('recommended')

    const glutenHousehold = household([member('m1', 'Zara', ['gluten'])])
    const glutenSwaps = suggestSwaps(
      resolved,
      glutenHousehold,
      defaults.catalog,
      defaults.prices,
      defaults.swaps,
    )
    expect(
      glutenSwaps.find((s) => s.ruleId === 'soy_sauce_to_low_sodium_soy_sauce')!.status,
    ).toBe('blocked')
    expect(glutenSwaps.find((s) => s.ruleId === 'soy_sauce_to_tamari')!.status).toBe(
      'recommended',
    )
  })

  it('blocks a swap when the target contains an allergen missing from rule.adds', () => {
    const soyHousehold = household([member('m1', 'Ayesha', ['soy'])])
    const resolved = resolveRecipe(
      recipe([ingredient('butter', 1, 'tbsp')]),
      data.catalog,
      data.fdcCache,
      data.overrides,
    )
    const brokenRule = {
      id: 'butter_to_soy_milk_undeclared',
      fromCatalogIds: ['butter'],
      toCatalogId: 'soy_milk',
      qtyFactor: 1,
      removes: ['milk'],
      adds: [],
      label: 'Swap butter → soy milk',
      note: 'Synthetic rule with a missing adds tag.',
      priority: 1,
    }
    const swaps = suggestSwaps(resolved, soyHousehold, data.catalog, data.prices, [brokenRule])
    expect(swaps).toHaveLength(1)
    expect(swaps[0].status).toBe('blocked')
    expect(swaps[0].blockedReason).toBe(
      'Not suitable — adds soy (Ayesha has a soy allergy)',
    )
  })

  it('reports the ingredient name and qtyFactor on every suggestion', () => {
    const swaps = swapsFor([ingredient('ghee', 2, 'tbsp')], plain)
    const ghee = swaps.find((s) => s.ruleId === 'ghee_to_vegetable_oil')!
    expect(ghee.ingredientName).toBe('ghee')
    expect(ghee.qtyFactor).toBe(1)
    expect(ghee.fromCatalogId).toBe('ghee')
    expect(ghee.toCatalogId).toBe('vegetable_oil')
    expect(ghee.toName).toBe('Vegetable oil')
  })
})

describe('default swaps data', () => {
  const defaults = loadDefaultData()

  it('contains at least 20 rules that all reference real catalog items', () => {
    expect(defaults.swaps.length).toBeGreaterThanOrEqual(20)
    const ids = new Set(defaults.catalog.map((c) => c.id))
    for (const rule of defaults.swaps) {
      expect(rule.label.length).toBeGreaterThan(0)
      expect(rule.note.length).toBeGreaterThan(0)
      expect(rule.qtyFactor).toBeGreaterThan(0)
      expect(ids.has(rule.toCatalogId)).toBe(true)
      for (const fromId of rule.fromCatalogIds) expect(ids.has(fromId)).toBe(true)
    }
  })

  it('has unique rule ids', () => {
    const ids = defaults.swaps.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
