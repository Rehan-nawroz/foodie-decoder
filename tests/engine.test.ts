import { describe, expect, it } from 'vitest'
import {
  analyzeRecipe,
  validateHousehold,
  validateRecipe,
} from '../shared/engine'
import { NEVER_SAFE_OK_COPY } from '../shared/constants'
import { convertToGrams } from '../shared/units'
import { parseIngredientLine } from '../shared/parse'
import { analyzeWithDefaults } from '../shared/data'
import type { AllergenTag, Condition, Household, Recipe, SwapSuggestion } from '../shared/types'
import tikkaJson from './fixtures/tikka.json'
import {
  buildTestData,
  household,
  ingredient,
  member,
  recipe,
} from './helpers'

const data = buildTestData()
const tikka = tikkaJson as unknown as Recipe

const analyze = (r: Recipe, h: Household) =>
  analyzeRecipe({
    recipe: r,
    household: h,
    catalog: data.catalog,
    fdcCache: data.fdcCache,
    overrides: data.overrides,
    prices: data.prices,
    swaps: data.swaps,
  })

const one = (
  name: string,
  allergies: AllergenTag[] = [],
  conditions: Condition[] = [],
) => household([member('m1', name, allergies, conditions)])

const FORBIDDEN = /\b(safe|safety|allergy-free|guaranteed|risk-free|cure|diagnos(e|is|ed))\b|100\s?%/i

describe('golden matrix: allergens', () => {
  it('1. peanut allergy + peanut butter → DANGER naming peanut butter', () => {
    const result = analyze(recipe([ingredient('peanut butter', 2, 'tbsp')]), one('Ayesha', ['peanut']))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('DANGER')
    expect(verdict.flags[0]).toMatchObject({ kind: 'allergy', status: 'DANGER', allergen: 'peanut' })
    expect(verdict.flags[0].reason).toBe('Contains peanut (from peanut butter). Ayesha has a peanut allergy.')
    expect(verdict.summary).toBe('DANGER — contains peanut (1 ingredient).')
  })

  it('2. peanut allergy + "may contain peanuts" → CAUTION with may-contain reason', () => {
    const result = analyze(recipe([ingredient('trail mix', 30, 'g')]), one('Ayesha', ['peanut']))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags).toHaveLength(1)
    expect(verdict.flags[0]).toMatchObject({ kind: 'traces', status: 'CAUTION', allergen: 'peanut' })
    expect(verdict.flags[0].reason).toBe(
      'May contain peanut (from trail mix). Ayesha has a peanut allergy — check the label or avoid.',
    )
  })

  it('3. peanut allergy + unknown "curry paste" → UNKNOWN overall, never OK', () => {
    const result = analyze(recipe([ingredient('curry paste', 1, 'tbsp')]), one('Ayesha', ['peanut']))
    const verdict = result.perMember[0]
    expect(result.unresolvedCount).toBe(1)
    expect(result.unresolvedNames).toEqual(['curry paste'])
    expect(verdict.status).toBe('UNKNOWN')
    expect(verdict.summary).not.toBe(NEVER_SAFE_OK_COPY)
    expect(verdict.flags[0].reason).toBe(
      'Could not verify "curry paste" — treat as may contain; check the label.',
    )
  })

  it('4. milk allergy + butter → DANGER', () => {
    const result = analyze(recipe([ingredient('butter', 1, 'tbsp')]), one('Ayesha', ['milk']))
    expect(result.perMember[0].status).toBe('DANGER')
    expect(result.perMember[0].flags[0].reason).toBe(
      'Contains milk (from butter). Ayesha has a milk allergy.',
    )
  })

  it('5. milk allergy + lactose-free milk → DANGER (milk protein)', () => {
    const result = analyze(
      recipe([ingredient('lactose-free milk', 1, 'cup')]),
      one('Ayesha', ['milk']),
    )
    expect(result.resolved[0].lactoseG).toBe(0)
    expect(result.perMember[0].status).toBe('DANGER')
    expect(result.perMember[0].flags[0].allergen).toBe('milk')
  })

  it('6. milk allergy + ghee → DANGER', () => {
    const result = analyze(recipe([ingredient('ghee', 1, 'tbsp')]), one('Ayesha', ['milk']))
    expect(result.perMember[0].status).toBe('DANGER')
  })

  it('dedupes contains + traces for the same allergen into a single DANGER flag', () => {
    const result = analyze(recipe([ingredient('peanut candy', 20, 'g')]), one('Ayesha', ['peanut']))
    const flags = result.perMember[0].flags.filter((f) => f.allergen === 'peanut')
    expect(flags).toHaveLength(1)
    expect(flags[0].status).toBe('DANGER')
    expect(flags[0].kind).toBe('allergy')
  })

  it('counts multiple ingredients containing the same allergen in the summary', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup'), ingredient('butter', 1, 'tbsp')]),
      one('Ayesha', ['milk']),
    )
    expect(result.perMember[0].status).toBe('DANGER')
    expect(result.perMember[0].flags).toHaveLength(2)
    expect(result.perMember[0].summary).toBe('DANGER — contains milk (2 ingredients).')
  })

  it('handles a member with multiple allergies', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup'), ingredient('egg', 1, 'piece')]),
      one('Ayesha', ['milk', 'egg']),
    )
    expect(result.perMember[0].status).toBe('DANGER')
    expect(result.perMember[0].flags.map((f) => f.allergen)).toEqual(['milk', 'egg'])
  })
})

describe('golden matrix: lactose intolerance', () => {
  it('7. 2 cups milk as 1 serving (≈23 g lactose) → DANGER', () => {
    const result = analyze(
      recipe([ingredient('milk', 2, 'cup')], 1),
      one('Sana', [], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('DANGER')
    expect(verdict.flags[0]).toMatchObject({ kind: 'lactose', status: 'DANGER' })
    expect(verdict.flags[0].reason).toContain('About 23 g lactose per serving (from milk).')
    expect(verdict.flags[0].reason).toContain('exceeds that')
    expect(verdict.summary).toContain('lactose per serving exceeds ~12 g')
  })

  it('8. 1 cup milk as 1 serving (≈11.5 g lactose) → CAUTION', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup')], 1),
      one('Sana', [], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags[0]).toMatchObject({ kind: 'lactose', status: 'CAUTION' })
    expect(verdict.flags[0].reason).toContain('About 11.5 g lactose per serving (from milk).')
    expect(verdict.flags[0].reason).toContain('smaller portions may be okay')
  })

  it('9. 1 cup milk in 4 servings (≈2.9 g lactose) → CAUTION', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup')], 4),
      one('Sana', [], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags[0].reason).toContain('About 2.9 g lactose per serving (from milk).')
  })

  it('10. 1 tbsp butter in 4 servings (≈0.02 g lactose) → no lactose flag', () => {
    const result = analyze(
      recipe([ingredient('butter', 1, 'tbsp')], 4),
      one('Sana', [], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.flags.filter((f) => f.kind === 'lactose')).toHaveLength(0)
    expect(verdict.status).toBe('OK')
  })

  it('11. ghee → no lactose flag', () => {
    const result = analyze(
      recipe([ingredient('ghee', 1, 'tbsp')], 1),
      one('Sana', [], ['lactose_intolerance']),
    )
    expect(result.perMember[0].flags.filter((f) => f.kind === 'lactose')).toHaveLength(0)
    expect(result.perMember[0].status).toBe('OK')
  })

  it('12. dairy item with unknown lactose value → UNKNOWN', () => {
    const result = analyze(
      recipe([ingredient('mystery dairy', 100, 'g')], 1),
      one('Sana', [], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('UNKNOWN')
    expect(verdict.flags[0]).toMatchObject({ kind: 'lactose', status: 'UNKNOWN' })
    expect(verdict.flags[0].reason).toBe(
      'Could not verify lactose amount in mystery dairy — check the label.',
    )
  })

  it('combines milk allergy DANGER and lactose DANGER for one member', () => {
    const result = analyze(
      recipe([ingredient('milk', 2, 'cup')], 1),
      one('Ayesha', ['milk'], ['lactose_intolerance']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('DANGER')
    expect(verdict.flags.filter((f) => f.status === 'DANGER')).toHaveLength(2)
    expect(verdict.summary).toContain('contains milk')
    expect(verdict.summary).toContain('lactose per serving exceeds ~12 g')
  })

  it('lactose is computed across multiple dairy ingredients', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup'), ingredient('heavy cream', 1, 'cup')], 1),
      one('Sana', [], ['lactose_intolerance']),
    )
    expect(result.resolved[0].lactoseG).toBeCloseTo(11.52, 5)
    expect(result.resolved[1].lactoseG).toBeCloseTo(7.14, 5)
    expect(result.perMember[0].flags[0].reason).toContain('from milk, heavy cream')
  })
})

describe('golden matrix: diabetes and hypertension', () => {
  it('13. added sugars 12 g/serving → CAUTION sugars with %DV', () => {
    const result = analyze(recipe([ingredient('syrup', 24, 'g')]), one('Bilal', [], ['diabetes']))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags).toHaveLength(1)
    expect(verdict.flags[0]).toMatchObject({ kind: 'diabetes', status: 'CAUTION' })
    expect(verdict.flags[0].reason).toBe(
      '~12 g added sugars per serving (24% DV; 20% DV = 10 g). Bilal has diabetes.',
    )
    expect(verdict.flags[0].metric?.pctDv).toBeCloseTo(24, 5)
  })

  it('14. added sugars 9.9 g, carbs 20 g → no diabetes flag', () => {
    const result = analyze(
      recipe([ingredient('syrup', 19.8, 'g'), ingredient('starch', 10.1, 'g')]),
      one('Bilal', [], ['diabetes']),
    )
    expect(result.perServing.addedSugarsG).toBeCloseTo(9.9, 5)
    expect(result.perServing.carbsG).toBeCloseTo(20, 5)
    expect(result.perMember[0].flags).toHaveLength(0)
    expect(result.perMember[0].status).toBe('OK')
  })

  it('15. carbs 50 g/serving → CAUTION carbs with carb choices', () => {
    const result = analyze(recipe([ingredient('starch', 50, 'g')]), one('Bilal', [], ['diabetes']))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags).toHaveLength(1)
    expect(verdict.flags[0].kind).toBe('diabetes')
    expect(verdict.flags[0].reason).toBe(
      '~50 g carbs per serving (3.3 carb choices; 1 choice = 15 g). Bilal has diabetes.',
    )
    expect(result.perServing.carbChoices).toBeCloseTo(50 / 15, 5)
  })

  it('16. added sugars missing, total sugars 15 g/serving → CAUTION with caveat', () => {
    const result = analyze(recipe([ingredient('juice', 100, 'g')]), one('Bilal', [], ['diabetes']))
    const verdict = result.perMember[0]
    expect(result.perServing.addedSugarsEstimated).toBe(true)
    expect(result.perServing.addedSugarsG).toBeCloseTo(15, 5)
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags).toHaveLength(1)
    expect(verdict.flags[0].reason).toBe(
      '~15 g total sugars (added sugars not reported) per serving (30% DV; 20% DV = 10 g). Bilal has diabetes.',
    )
  })

  it('can raise both diabetes flags when sugars and carbs both exceed thresholds', () => {
    const result = analyze(recipe([ingredient('syrup', 100, 'g')]), one('Bilal', [], ['diabetes']))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags.filter((f) => f.kind === 'diabetes')).toHaveLength(2)
  })

  it('17. sodium 460 mg/serving → CAUTION (boundary inclusive)', () => {
    const result = analyze(recipe([ingredient('broth', 100, 'g')]), one('Bilal', [], ['hypertension']))
    const verdict = result.perMember[0]
    expect(result.perServing.sodiumMg).toBeCloseTo(460, 5)
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags[0]).toMatchObject({ kind: 'hypertension', status: 'CAUTION' })
    expect(verdict.flags[0].reason).toBe(
      '~460 mg sodium per serving (20% DV; 20% DV = 460 mg). Bilal has hypertension.',
    )
  })

  it('18. sodium 459 mg/serving → no hypertension flag', () => {
    const result = analyze(
      recipe([ingredient('broth 459', 100, 'g')]),
      one('Bilal', [], ['hypertension']),
    )
    expect(result.perServing.sodiumMg).toBeCloseTo(459, 5)
    expect(result.perMember[0].flags).toHaveLength(0)
    expect(result.perMember[0].status).toBe('OK')
  })

  it('19. sodium 1,000 mg/serving → CAUTION, 43% DV', () => {
    const result = analyze(
      recipe([ingredient('broth high', 100, 'g')]),
      one('Bilal', [], ['hypertension']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('CAUTION')
    expect(verdict.flags[0].reason).toBe(
      '~1,000 mg sodium per serving (43% DV; 20% DV = 460 mg). Bilal has hypertension.',
    )
    expect(verdict.flags[0].metric?.pctDv).toBeCloseTo(43.478, 2)
  })
})

describe('golden matrix: OK, confidence, and unresolved rules', () => {
  it('20. no conditions or allergies, all resolved → OK with exact copy', () => {
    const result = analyze(recipe([ingredient('apple', 1, 'piece')]), one('Rohan'))
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('OK')
    expect(verdict.flags).toEqual([])
    expect(verdict.summary).toBe('No known conflict — still check the label.')
    expect(verdict.summary).toBe(NEVER_SAFE_OK_COPY)
  })

  it('21. extraction confidence 0.6 → UNKNOWN unless confirmed', () => {
    const result = analyze(
      recipe([ingredient('apple', 1, 'piece', { confidence: 0.6 })]),
      one('Rohan'),
    )
    const verdict = result.perMember[0]
    expect(result.resolved[0].unresolvedReasons).toContain('low_confidence')
    expect(verdict.status).toBe('UNKNOWN')
    expect(verdict.flags[0].kind).toBe('unknown')
    expect(verdict.summary).toContain('UNKNOWN — 1 ingredient could not be verified for Rohan.')
  })

  it('22. confidence 0.6 confirmed in Review → treated as 1 and resolved', () => {
    const result = analyze(
      recipe([ingredient('apple', 1, 'piece', { confidence: 0.6, confirmed: true })]),
      one('Rohan'),
    )
    expect(result.resolved[0].confidence).toBe(1)
    expect(result.resolved[0].unresolved).toBe(false)
    expect(result.perMember[0].status).toBe('OK')
  })

  it('23. unconvertible unit with no density → UNKNOWN', () => {
    const result = analyze(recipe([ingredient('mystery leaf', 1, 'cup')]), one('Rohan'))
    expect(result.resolved[0].unresolvedReasons).toContain('unconvertible_unit')
    expect(result.perMember[0].status).toBe('UNKNOWN')
    expect(result.perMember[0].flags[0].reason).toBe(
      'Could not verify "mystery leaf" — treat as may contain; check the label.',
    )
  })

  it('24. vague "a splash of milk" with catalog estimate → uncertainty note; UNKNOWN unless confirmed', () => {
    const parsed = parseIngredientLine('a splash of milk')
    expect(parsed).not.toBeNull()
    expect(parsed!.uncertainty).toContain('quantity estimated')
    expect(parsed!.confidence).toBe(0.6)

    const vagueRecipe = recipe([
      {
        id: 'ing-1',
        raw: parsed!.raw,
        name: parsed!.name,
        qty: parsed!.qty,
        unit: parsed!.unit,
        confidence: parsed!.confidence,
      },
    ])
    const unconfirmed = analyze(vagueRecipe, one('Rohan'))
    expect(unconfirmed.resolved[0].grams).toBe(15)
    expect(unconfirmed.resolved[0].unresolvedReasons).toContain('low_confidence')
    expect(unconfirmed.perMember[0].status).toBe('UNKNOWN')

    const confirmed = analyze(
      recipe([{ ...vagueRecipe.ingredients[0], confirmed: true }]),
      one('Rohan'),
    )
    expect(confirmed.resolved[0].grams).toBe(15)
    expect(confirmed.resolved[0].unresolved).toBe(false)
    expect(confirmed.perMember[0].status).toBe('OK')
  })

  it('25. missing sodium in per-100g data → UNKNOWN, not OK', () => {
    const result = analyze(recipe([ingredient('no sodium food', 100, 'g')]), one('Rohan'))
    expect(result.resolved[0].unresolvedReasons).toContain('missing_nutrition')
    expect(result.perMember[0].status).toBe('UNKNOWN')
    expect(result.perMember[0].status).not.toBe('OK')
  })

  it('36. member with no allergies or conditions + unresolved ingredient → UNKNOWN', () => {
    const result = analyze(recipe([ingredient('apple', 1, 'piece', { confidence: 0.6 })]), one('Rohan'))
    expect(result.perMember[0].status).toBe('UNKNOWN')
  })

  it('33. DANGER + UNKNOWN both present → overall DANGER, UNKNOWN still listed', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup'), ingredient('apple', 1, 'piece', { confidence: 0.6 })]),
      one('Ayesha', ['milk']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('DANGER')
    expect(verdict.flags.map((f) => f.status)).toContain('UNKNOWN')
    expect(verdict.flags.map((f) => f.status)).toContain('DANGER')
    expect(verdict.summary).toBe('DANGER — contains milk (1 ingredient).')
  })

  it('34. UNKNOWN + CAUTION both present → overall UNKNOWN', () => {
    const result = analyze(
      recipe([ingredient('broth', 100, 'g'), ingredient('apple', 1, 'piece', { confidence: 0.6 })]),
      one('Bilal', [], ['hypertension']),
    )
    const verdict = result.perMember[0]
    expect(verdict.status).toBe('UNKNOWN')
    expect(verdict.flags.map((f) => f.status)).toContain('CAUTION')
    expect(verdict.flags.map((f) => f.status)).toContain('UNKNOWN')
    expect(verdict.summary).toMatch(/^UNKNOWN — 1 ingredient could not be verified/)
  })
})

describe('golden matrix: nutrition math, validation, and cost', () => {
  it('26. per-serving math halves when servings double', () => {
    const two = analyze(recipe([ingredient('milk', 240, 'g')], 2), one('Rohan'))
    const four = analyze(recipe([ingredient('milk', 240, 'g')], 4), one('Rohan'))
    expect(two.recipeNutrients.energyKcal).toBeCloseTo(144, 5)
    expect(two.perServing.energyKcal).toBeCloseTo(72, 5)
    expect(four.perServing.energyKcal).toBeCloseTo(36, 5)
    expect(four.perServing.proteinG).toBeCloseTo(two.perServing.proteinG / 2, 5)
    expect(four.perServing.carbsG).toBeCloseTo(two.perServing.carbsG / 2, 5)
    expect(four.perServing.sodiumMg).toBeCloseTo(two.perServing.sodiumMg / 2, 5)
    expect(four.perServing.carbChoices).toBeCloseTo(two.perServing.carbChoices / 2, 5)
  })

  it('computes %DV values from FDA daily values', () => {
    const result = analyze(recipe([ingredient('milk', 240, 'g')], 1), one('Rohan'))
    expect(result.perServing.pctDv.sodium).toBeCloseTo((40 * 2.4 * 100) / 2300, 5)
    expect(result.perServing.pctDv.protein).toBeCloseTo((3.2 * 2.4 * 100) / 50, 5)
    expect(result.perServing.pctDv.fat).toBeCloseTo((3.3 * 2.4 * 100) / 78, 5)
    expect(result.perServing.pctDv.saturatedFat).toBeCloseTo((2.0 * 2.4 * 100) / 20, 5)
    expect(result.perServing.pctDv.carbs).toBeCloseTo((4.8 * 2.4 * 100) / 275, 5)
    expect(result.perServing.pctDv.addedSugars).toBe(0)
  })

  it('27. servings 0 or negative are rejected by validation', () => {
    const base = recipe([ingredient('apple', 1, 'piece')], 0)
    expect(validateRecipe(base).join(' ')).toContain('Servings')
    expect(validateRecipe({ ...base, servings: -2 }).join(' ')).toContain('Servings')
    expect(validateRecipe({ ...base, servings: Number.NaN }).join(' ')).toContain('Servings')
    expect(() => analyze(base, one('Rohan'))).toThrow(/Servings/)

    expect(validateRecipe({ ...base, servings: 1, ingredients: [] }).join(' ')).toContain('at least one ingredient')
    expect(validateRecipe({ ...base, servings: 1, ingredients: [ingredient('  ', 1, 'piece')] }).join(' ')).toContain('needs a name')
    expect(validateRecipe({ ...base, servings: 1, ingredients: [ingredient('apple', -1, 'piece')] }).join(' ')).toContain('invalid quantity')
    expect(validateRecipe({ ...base, servings: 1 })).toEqual([])
  })

  it('validates the household has at least one member and a non-negative budget', () => {
    expect(validateHousehold(household([])).join(' ')).toContain('at least one household member')
    expect(validateHousehold(household([member('m1', 'Ayesha')], -5)).join(' ')).toContain('Weekly budget')
    expect(validateHousehold(household([member('m1', 'Ayesha')], 44))).toEqual([])
    expect(() => analyze(recipe([ingredient('apple', 1, 'piece')]), household([]))).toThrow(
      /household member/,
    )
  })

  it('28. cost: milk 240 g at $4.187/gal ≈ $0.265', () => {
    const result = analyze(recipe([ingredient('milk', 240, 'g')], 1), one('Rohan'))
    expect(result.cost.recipeUsd).toBeCloseTo(0.2655, 3)
    expect(Math.abs(result.cost.recipeUsd - 0.265)).toBeLessThan(0.005)
    expect(result.cost.perServingUsd).toBeCloseTo(result.cost.recipeUsd, 6)
    expect(result.cost.lineItems[0]).toMatchObject({ name: 'milk', priced: true, pantryStaple: false })
    expect(result.cost.pricedIngredientCount).toBe(1)
    expect(result.cost.unpricedCount).toBe(0)
  })

  it('29. budget: weekly $44, 4 members, $1.55/serving → meal $6.20, 14% budget, 7 meals/wk', () => {
    const result = analyze(
      recipe([ingredient('cost item', 1, 'cup')], 1),
      household([
        member('m1', 'Ayesha'),
        member('m2', 'Bilal'),
        member('m3', 'Sana'),
        member('m4', 'Rohan'),
      ], 44),
    )
    expect(result.cost.recipeUsd).toBeCloseTo(1.55, 5)
    expect(result.cost.perServingUsd).toBeCloseTo(1.55, 5)
    expect(result.cost.householdMealUsd).toBeCloseTo(6.2, 5)
    expect(result.cost.pctWeeklyBudgetForHouseholdMeal).toBeCloseTo((6.2 / 44) * 100, 3)
    expect(result.cost.pctWeeklyBudgetForHouseholdMeal).toBeCloseTo(14.09, 1)
    expect(result.cost.mealsAffordablePerWeek).toBe(7)
  })

  it('treats pantry staples as $0 with a note and counts unpriced ingredients', () => {
    const saltResult = analyze(recipe([ingredient('salt', 1, 'tsp')]), one('Rohan'))
    expect(saltResult.cost.recipeUsd).toBe(0)
    expect(saltResult.cost.pantryStapleCount).toBe(1)
    expect(saltResult.cost.lineItems[0]).toMatchObject({ pantryStaple: true, costUsd: 0 })
    expect(saltResult.cost.lineItems[0].note).toContain('pantry staple')

    const unpriced = analyze(recipe([ingredient('trail mix', 30, 'g')]), one('Rohan'))
    expect(unpriced.cost.unpricedCount).toBe(1)
    expect(unpriced.cost.pricedIngredientCount).toBe(0)
    expect(unpriced.cost.lineItems[0].priced).toBe(false)
    expect(unpriced.cost.lineItems[0].costUsd).toBeNull()
  })

  it('guards against a zero budget', () => {
    const result = analyze(
      recipe([ingredient('cost item', 1, 'cup')], 1),
      household([member('m1', 'Ayesha')], 0),
    )
    expect(result.cost.pctWeeklyBudgetForHouseholdMeal).toBe(0)
    expect(result.cost.mealsAffordablePerWeek).toBe(0)
  })
})

describe('golden matrix: swaps and copy scan', () => {
  it('30. swap that adds soy when a member has a soy allergy is blocked, not recommended', () => {
    const result = analyze(
      recipe([ingredient('milk', 1, 'cup')]),
      household([member('m1', 'Rohan', ['soy'])]),
    )
    const soySwap = result.swaps.find((s) => s.ruleId === 'milk_to_soy_milk')
    expect(soySwap).toBeDefined()
    expect(soySwap?.status).toBe('blocked')
    expect(soySwap?.blockedReason).toBe('Not suitable — adds soy (Rohan has a soy allergy)')
    const oatSwap = result.swaps.find((s) => s.ruleId === 'milk_to_oat_milk')
    expect(oatSwap?.status).toBe('recommended')
    expect(result.swaps.filter((s) => s.status === 'recommended').every((s) => !s.adds.includes('soy'))).toBe(true)
  })

  it('31. lactose-free milk swap is not offered to a milk-allergy-only household, and is blocked if both conditions exist', () => {
    const milkAllergyOnly = analyze(
      recipe([ingredient('milk', 1, 'cup')]),
      one('Ayesha', ['milk']),
    )
    expect(milkAllergyOnly.swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')).toBeUndefined()

    const mixed = analyze(
      recipe([ingredient('milk', 1, 'cup')]),
      household([
        member('m1', 'Ayesha', ['milk']),
        member('m2', 'Sana', [], ['lactose_intolerance']),
      ]),
    )
    const lactoseSwap = mixed.swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')
    expect(lactoseSwap?.status).toBe('blocked')
    expect(lactoseSwap?.blockedReason).toBe(
      'Not suitable — still contains milk (Ayesha has a milk allergy)',
    )

    const lactoseOnly = analyze(
      recipe([ingredient('milk', 1, 'cup')]),
      one('Sana', [], ['lactose_intolerance']),
    )
    const offered = lactoseOnly.swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')
    expect(offered?.status).toBe('recommended')
    expect(offered?.removes).toEqual(['lactose'])
  })

  it('32. swap delta is computed from the price table', () => {
    const result = analyze(recipe([ingredient('butter', 1, 'tbsp')]), one('Rohan'))
    const swap = result.swaps.find((s) => s.ruleId === 'butter_to_olive_oil')
    expect(swap).toBeDefined()
    const butter = data.catalog.find((c) => c.id === 'butter')!
    const oil = data.catalog.find((c) => c.id === 'olive_oil')!
    const oldCost = 14.2 * 0.01
    const newGrams = convertToGrams(0.8, 'tbsp', oil)!
    const newCost = newGrams * 0.02
    expect(newGrams).toBe(8)
    expect(swap?.oldCostUsd).toBeCloseTo(oldCost, 6)
    expect(swap?.newCostUsd).toBeCloseTo(newCost, 6)
    expect(swap?.costDeltaUsd).toBeCloseTo(newCost - oldCost, 6)
    expect(swap?.oldCostUsd).toBeCloseTo(convertToGrams(1, 'tbsp', butter)! * 0.01, 6)

    const sugarResult = analyze(recipe([ingredient('sugar', 1, 'tbsp')]), one('Rohan'))
    const halve = sugarResult.swaps.find((s) => s.ruleId === 'sugar_halve')
    expect(halve?.qtyFactor).toBe(0.5)
    expect(halve?.oldCostUsd).toBeCloseTo(12.6 * 0.002, 6)
    expect(halve?.newCostUsd).toBeCloseTo(6.3 * 0.002, 6)
    expect(halve?.costDeltaUsd).toBeCloseTo(-0.0126, 6)
  })

  it('35. copy scan across verdict and swap strings finds no forbidden words', () => {
    const scenarios: { r: Recipe; h: Household }[] = [
      { r: recipe([ingredient('milk', 2, 'cup')], 1), h: one('Ayesha', ['milk'], ['lactose_intolerance']) },
      { r: recipe([ingredient('milk', 1, 'cup'), ingredient('butter', 1, 'tbsp')]), h: one('Ayesha', ['milk']) },
      { r: recipe([ingredient('peanut butter', 2, 'tbsp')]), h: one('Rohan', ['peanut']) },
      { r: recipe([ingredient('trail mix', 30, 'g')]), h: one('Rohan', ['peanut']) },
      { r: recipe([ingredient('syrup', 24, 'g')]), h: one('Bilal', [], ['diabetes']) },
      { r: recipe([ingredient('juice', 100, 'g')]), h: one('Bilal', [], ['diabetes']) },
      { r: recipe([ingredient('starch', 50, 'g')]), h: one('Bilal', [], ['diabetes']) },
      { r: recipe([ingredient('broth', 100, 'g')]), h: one('Bilal', [], ['hypertension']) },
      { r: recipe([ingredient('curry paste', 1, 'tbsp')]), h: one('Rohan') },
      { r: recipe([ingredient('apple', 1, 'piece')]), h: one('Rohan') },
      {
        r: recipe([ingredient('milk', 1, 'cup'), ingredient('soy sauce', 1, 'tbsp'), ingredient('heavy cream', 1, 'cup')]),
        h: household([
          member('m1', 'Ayesha', ['milk', 'soy']),
          member('m2', 'Sana', [], ['lactose_intolerance']),
          member('m3', 'Bilal', [], ['hypertension', 'diabetes']),
        ]),
      },
    ]

    const strings: string[] = [NEVER_SAFE_OK_COPY]
    for (const scenario of scenarios) {
      const result = analyze(scenario.r, scenario.h)
      for (const verdict of result.perMember) {
        strings.push(verdict.summary)
        for (const flag of verdict.flags) strings.push(flag.reason)
      }
      for (const swap of result.swaps) {
        strings.push(swap.label, swap.note)
        if (swap.blockedReason) strings.push(swap.blockedReason)
      }
    }

    expect(strings.length).toBeGreaterThan(20)
    for (const text of strings) {
      expect(text, `forbidden copy in: ${text}`).not.toMatch(FORBIDDEN)
    }
  })
})

describe('Tikka Masala integration with default data', () => {
  const demoHousehold = household(
    [
      member('m1', 'Alina'),
      member('m2', 'Ayesha', ['milk'], ['diabetes']),
      member('m3', 'Bilal', [], ['hypertension']),
      member('m4', 'Zara', ['peanut', 'sesame'], ['lactose_intolerance']),
    ],
    82,
  )

  it('resolves every ingredient from the committed catalog and FDC cache', () => {
    const result = analyzeWithDefaults(tikka, demoHousehold)
    expect(result.unresolvedCount).toBe(0)
    expect(result.unresolvedNames).toEqual([])
    expect(result.resolved).toHaveLength(15)
    expect(result.resolved.every((r) => r.grams !== null && r.nutrients !== null)).toBe(true)
  })

  it('produces the expected household verdicts', () => {
    const result = analyzeWithDefaults(tikka, demoHousehold)
    const [alina, ayesha, bilal, zara] = result.perMember

    expect(alina.status).toBe('OK')
    expect(alina.summary).toBe(NEVER_SAFE_OK_COPY)

    expect(ayesha.status).toBe('DANGER')
    expect(ayesha.flags.some((f) => f.kind === 'allergy' && f.allergen === 'milk')).toBe(true)
    expect(ayesha.flags.some((f) => f.kind === 'diabetes' && f.status === 'CAUTION')).toBe(true)
    expect(ayesha.summary).toBe('DANGER — contains milk (2 ingredients).')

    expect(bilal.status).toBe('CAUTION')
    expect(bilal.flags.some((f) => f.kind === 'hypertension')).toBe(true)
    expect(result.perServing.sodiumMg).toBeGreaterThanOrEqual(460)

    expect(zara.status).toBe('CAUTION')
    expect(zara.flags.some((f) => f.kind === 'lactose')).toBe(true)
    expect(result.perServing.addedSugarsEstimated).toBe(true)
    expect(result.perServing.addedSugarsG).toBeGreaterThanOrEqual(10)
  })

  it('computes cost per serving and budget framing', () => {
    const result = analyzeWithDefaults(tikka, demoHousehold)
    expect(result.cost.recipeUsd).toBeGreaterThan(3)
    expect(result.cost.perServingUsd).toBeCloseTo(result.cost.recipeUsd / 4, 6)
    expect(result.cost.householdMealUsd).toBeCloseTo(result.cost.perServingUsd * 4, 6)
    expect(result.cost.pctWeeklyBudgetForHouseholdMeal).toBeCloseTo(
      (result.cost.householdMealUsd / 82) * 100,
      6,
    )
    expect(result.cost.pricedIngredientCount).toBeGreaterThan(10)
    expect(result.cost.pantryStapleCount).toBe(1)
    expect(result.cost.unpricedCount).toBe(0)
    expect(result.cost.mealsAffordablePerWeek).toBeGreaterThanOrEqual(1)
  })

  it('offers the expected swaps and respects allergies', () => {
    const result = analyzeWithDefaults(tikka, demoHousehold)
    const ids = result.swaps.map((s) => s.ruleId)
    expect(ids).toContain('butter_to_olive_oil')
    expect(ids).toContain('milk_to_oat_milk')
    expect(ids).toContain('salt_to_dried_herbs')
    expect(ids).toContain('sugar_halve')
    const milkOat = result.swaps.find((s) => s.ruleId === 'milk_to_oat_milk')
    expect(milkOat?.status).toBe('recommended')
    expect(milkOat?.removes).toEqual(['milk'])
    expect(result.swaps.every((s: SwapSuggestion) => s.label && s.note.length > 0)).toBe(true)
    expect(result.swaps.some((s) => s.ruleId === 'milk_to_lactose_free_milk' && s.status === 'recommended')).toBe(false)
    const lactoseFree = result.swaps.find((s) => s.ruleId === 'milk_to_lactose_free_milk')
    expect(lactoseFree?.status).toBe('blocked')
    expect(lactoseFree?.blockedReason).toContain('still contains milk')
  })

  it('contains no forbidden words in any generated verdict or swap copy', () => {
    const result = analyzeWithDefaults(tikka, demoHousehold)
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
})
