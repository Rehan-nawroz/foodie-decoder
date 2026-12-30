import { describe, expect, it } from 'vitest'
import { analyzeWithDefaults } from '../shared/data'
import type { Status } from '../shared/types'
import {
  DEMO_HOUSEHOLD,
  demoHousehold,
  demoRecipes,
  findDemoRecipeByName,
} from '../src/lib/demo'

const FORBIDDEN =
  /\b(safe|safety|allergy[\s-]?free|guaranteed|risk[\s-]?free|cure|diagnos(e|is|ed))\b|100\s?%/i

describe('demo seed data', () => {
  it('defines the four-person demo household with documented allergies, conditions, and budget', () => {
    expect(DEMO_HOUSEHOLD.weeklyBudgetUsd).toBe(82)
    expect(DEMO_HOUSEHOLD.budgetPreset).toBe('snap_household')
    expect(DEMO_HOUSEHOLD.members.map((m) => m.name)).toEqual(['Alina', 'Ayesha', 'Bilal', 'Zara'])
    expect(DEMO_HOUSEHOLD.members[0]).toMatchObject({ age: 38, allergies: [], conditions: [] })
    expect(DEMO_HOUSEHOLD.members[1]).toMatchObject({
      age: 12,
      allergies: ['milk'],
      conditions: ['diabetes'],
    })
    expect(DEMO_HOUSEHOLD.members[2]).toMatchObject({
      age: 45,
      allergies: [],
      conditions: ['hypertension'],
    })
    expect(DEMO_HOUSEHOLD.members[3]).toMatchObject({
      age: 9,
      allergies: ['peanut', 'sesame'],
      conditions: ['lactose_intolerance'],
    })
  })

  it('returns a deep copy of the demo household so edits do not mutate the constant', () => {
    const copy = demoHousehold()
    expect(copy).toEqual(DEMO_HOUSEHOLD)
    copy.members[1].allergies.push('soy')
    copy.weeklyBudgetUsd = 1
    expect(DEMO_HOUSEHOLD.members[1].allergies).toEqual(['milk'])
    expect(DEMO_HOUSEHOLD.weeklyBudgetUsd).toBe(82)
  })

  it('loads the three demo recipes with stable ids and demo source', () => {
    const recipes = demoRecipes()
    expect(recipes.map((r) => r.dishName)).toEqual([
      'Chicken Tikka Masala',
      'Peanut Sesame Noodles',
      'Soy-Glazed Stir-Fry',
    ])
    for (const recipe of recipes) {
      expect(recipe.source).toBe('demo')
      expect(recipe.servings).toBe(4)
      expect(recipe.ingredients.length).toBeGreaterThan(5)
      expect(recipe.ingredients.map((i) => i.id)).toEqual(
        recipe.ingredients.map((_, index) => `ing-${index + 1}`),
      )
      for (const ingredient of recipe.ingredients) {
        expect(ingredient.confidence).toBeGreaterThanOrEqual(0.5)
        expect(ingredient.confidence).toBeLessThanOrEqual(1)
        expect(ingredient.raw.length).toBeGreaterThan(0)
      }
    }
  })

  it('returns fresh copies from demoRecipes so edits do not leak across loads', () => {
    const first = demoRecipes()
    first[0].ingredients[0].qty = 9999
    first[0].uncertainties.push('mutated')
    const second = demoRecipes()
    expect(second[0].ingredients[0].qty).not.toBe(9999)
    expect(second[0].uncertainties).toEqual([])
  })
})

describe('demo recipes analyzed with the demo household', () => {
  const expected: Record<string, Record<string, Status>> = {
    'Chicken Tikka Masala': { Alina: 'OK', Ayesha: 'DANGER', Bilal: 'CAUTION', Zara: 'CAUTION' },
    'Peanut Sesame Noodles': { Alina: 'OK', Ayesha: 'CAUTION', Bilal: 'CAUTION', Zara: 'DANGER' },
    'Soy-Glazed Stir-Fry': { Alina: 'OK', Ayesha: 'OK', Bilal: 'CAUTION', Zara: 'DANGER' },
  }

  for (const recipe of demoRecipes()) {
    it(`${recipe.dishName}: resolves every ingredient and matches expected verdicts`, () => {
      const result = analyzeWithDefaults(recipe, demoHousehold())
      expect(result.unresolvedCount).toBe(0)
      expect(result.unresolvedNames).toEqual([])
      expect(result.resolved.every((item) => item.grams !== null && item.nutrients !== null)).toBe(
        true,
      )
      for (const verdict of result.perMember) {
        expect(verdict.status, `${recipe.dishName} → ${verdict.memberName}`).toBe(
          expected[recipe.dishName][verdict.memberName],
        )
      }
      expect(result.cost.perServingUsd).toBeGreaterThan(0)
      expect(result.cost.recipeUsd).toBeCloseTo(result.cost.perServingUsd * recipe.servings, 6)
      expect(result.swaps.length).toBeGreaterThan(0)
    })

    it(`${recipe.dishName}: verdict and swap copy contains no forbidden words`, () => {
      const result = analyzeWithDefaults(recipe, demoHousehold())
      const strings: string[] = []
      for (const verdict of result.perMember) {
        strings.push(verdict.summary)
        for (const flag of verdict.flags) strings.push(flag.reason)
      }
      for (const swap of result.swaps) {
        strings.push(swap.label, swap.note)
        if (swap.blockedReason) strings.push(swap.blockedReason)
      }
      for (const text of strings) {
        expect(text, `forbidden copy in: ${text}`).not.toMatch(FORBIDDEN)
      }
    })
  }

  it('blocks milk → lactose-free milk for the milk-allergy demo household', () => {
    const tikka = demoRecipes()[0]
    const result = analyzeWithDefaults(tikka, demoHousehold())
    const lactoseFree = result.swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')
    expect(lactoseFree?.status).toBe('blocked')
    expect(lactoseFree?.blockedReason).toContain('still contains milk')
  })

  it('recommends peanut butter → sunflower seed butter for the noodles recipe', () => {
    const noodles = demoRecipes()[1]
    const result = analyzeWithDefaults(noodles, demoHousehold())
    const swap = result.swaps.find((s) => s.ruleId === 'peanut_butter_to_sunflower_seed_butter')
    expect(swap?.status).toBe('recommended')
    expect(swap?.removes).toContain('peanut')
  })
})

describe('findDemoRecipeByName', () => {
  it('matches exact and case-insensitive names', () => {
    const match = findDemoRecipeByName('Chicken Tikka Masala')
    expect(match?.dishName).toBe('Chicken Tikka Masala')
    expect(match?.source).toBe('dish')
    expect(findDemoRecipeByName('  chicken   tikka masala ')?.dishName).toBe(
      'Chicken Tikka Masala',
    )
  })

  it('matches partial names and token subsets', () => {
    expect(findDemoRecipeByName('tikka')?.dishName).toBe('Chicken Tikka Masala')
    expect(findDemoRecipeByName('peanut noodles')?.dishName).toBe('Peanut Sesame Noodles')
    expect(findDemoRecipeByName('soy stir fry')?.dishName).toBe('Soy-Glazed Stir-Fry')
  })

  it('returns null for unknown or empty queries', () => {
    expect(findDemoRecipeByName('pizza')).toBeNull()
    expect(findDemoRecipeByName('')).toBeNull()
    expect(findDemoRecipeByName('   ')).toBeNull()
  })
})
