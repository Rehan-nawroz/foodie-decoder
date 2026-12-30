import { describe, expect, it } from 'vitest'
import { parseIngredientLine, parseRecipeText } from '../shared/parse'

describe('parseIngredientLine', () => {
  it('parses simple quantity, unit, and name', () => {
    const parsed = parseIngredientLine('2 cups whole milk')
    expect(parsed).toMatchObject({ qty: 2, unit: 'cup', name: 'whole milk', confidence: 0.9 })
    expect(parsed?.uncertainty).toBeUndefined()
  })

  it('parses mixed numbers with spaces', () => {
    const parsed = parseIngredientLine('1 1/2 tsp salt')
    expect(parsed?.qty).toBe(1.5)
    expect(parsed?.unit).toBe('tsp')
    expect(parsed?.name).toBe('salt')
  })

  it('parses unicode fractions standalone and attached to a whole number', () => {
    expect(parseIngredientLine('½ cup sugar')).toMatchObject({ qty: 0.5, unit: 'cup', name: 'sugar' })
    expect(parseIngredientLine('1½ tbsp olive oil')).toMatchObject({
      qty: 1.5,
      unit: 'tbsp',
      name: 'olive oil',
    })
    expect(parseIngredientLine('⅔ cup milk')?.qty).toBeCloseTo(2 / 3, 5)
  })

  it('parses simple fractions', () => {
    expect(parseIngredientLine('1/4 tsp turmeric')).toMatchObject({
      qty: 0.25,
      unit: 'tsp',
      name: 'turmeric',
    })
  })

  it('uses the midpoint of a quantity range and flags it', () => {
    const parsed = parseIngredientLine('2-3 cloves garlic')
    expect(parsed?.qty).toBe(2.5)
    expect(parsed?.unit).toBe('clove')
    expect(parsed?.name).toBe('garlic')
    expect(parsed?.uncertainty).toContain('range')
  })

  it('parses ranges written with "to"', () => {
    const parsed = parseIngredientLine('1 to 2 tbsp sugar')
    expect(parsed?.qty).toBe(1.5)
    expect(parsed?.unit).toBe('tbsp')
    expect(parsed?.name).toBe('sugar')
    expect(parsed?.uncertainty).toContain('range')
  })

  it('treats a bare count as pieces', () => {
    const parsed = parseIngredientLine('3 large eggs')
    expect(parsed).toMatchObject({ qty: 3, unit: 'piece', name: 'large eggs', confidence: 0.8 })
  })

  it('handles case-sensitive T and t abbreviations', () => {
    expect(parseIngredientLine('2 T olive oil')).toMatchObject({ qty: 2, unit: 'tbsp', name: 'olive oil' })
    expect(parseIngredientLine('2 t cumin')).toMatchObject({ qty: 2, unit: 'tsp', name: 'cumin' })
  })

  it('handles weight and volume units', () => {
    expect(parseIngredientLine('500 g chicken breast')).toMatchObject({
      qty: 500,
      unit: 'g',
      name: 'chicken breast',
    })
    expect(parseIngredientLine('1.5 kg potatoes')).toMatchObject({ qty: 1.5, unit: 'kg', name: 'potatoes' })
    expect(parseIngredientLine('250 ml milk')).toMatchObject({ qty: 250, unit: 'ml', name: 'milk' })
    expect(parseIngredientLine('2 slices bread')).toMatchObject({ qty: 2, unit: 'slice', name: 'bread' })
  })

  it('strips parenthetical pack sizes and keeps them as a note', () => {
    const parsed = parseIngredientLine('1 (14 oz) can diced tomatoes')
    expect(parsed).toMatchObject({ qty: 1, unit: 'can', name: 'diced tomatoes', note: '14 oz' })
  })

  it('extracts a note after a comma', () => {
    const parsed = parseIngredientLine('2 tbsp butter, softened')
    expect(parsed).toMatchObject({ qty: 2, unit: 'tbsp', name: 'butter', note: 'softened' })
  })

  it('extracts a parenthetical preparation note from the ingredient name', () => {
    const parsed = parseIngredientLine('1 onion (chopped)')
    expect(parsed).toMatchObject({ qty: 1, unit: 'piece', name: 'onion', note: 'chopped' })
  })

  it('parses vague "a splash of" and "a pinch of" lines with low confidence', () => {
    const splash = parseIngredientLine('a splash of milk')
    expect(splash).toMatchObject({ qty: null, unit: 'splash', name: 'milk', confidence: 0.6 })
    expect(splash?.uncertainty).toContain('quantity estimated')
    const pinch = parseIngredientLine('a pinch of salt')
    expect(pinch).toMatchObject({ qty: null, unit: 'pinch', name: 'salt', confidence: 0.6 })
  })

  it('parses "to taste" and "some" lines', () => {
    const toTaste = parseIngredientLine('salt to taste')
    expect(toTaste).toMatchObject({ qty: null, unit: 'to_taste', name: 'salt', confidence: 0.6 })
    expect(toTaste?.uncertainty).toContain('quantity not specified')
    const some = parseIngredientLine('some cilantro')
    expect(some).toMatchObject({ qty: null, unit: 'unknown', name: 'cilantro', confidence: 0.5 })
  })

  it('marks non-convertible household units as unknown while keeping the ingredient name', () => {
    const parsed = parseIngredientLine('1 bunch spinach')
    expect(parsed).toMatchObject({ qty: 1, unit: 'unknown', name: 'spinach' })
  })

  it('strips bullets and list numbering', () => {
    expect(parseIngredientLine('- 1 cup milk')).toMatchObject({ qty: 1, unit: 'cup', name: 'milk' })
    expect(parseIngredientLine('1. 2 eggs')).toMatchObject({ qty: 2, unit: 'piece', name: 'eggs' })
  })

  it('returns null for blank lines, headings, and unit-only lines', () => {
    expect(parseIngredientLine('')).toBeNull()
    expect(parseIngredientLine('   ')).toBeNull()
    expect(parseIngredientLine('Ingredients:')).toBeNull()
    expect(parseIngredientLine('For the sauce:')).toBeNull()
    expect(parseIngredientLine('2 tbsp')).toBeNull()
  })
})

describe('parseRecipeText', () => {
  const text = [
    'Ingredients:',
    '2 cups whole milk',
    '1 tbsp butter, softened',
    'Salt to taste',
    '',
    'Instructions:',
    '1. Mix everything and simmer for 20 minutes.',
    '2. Serve hot.',
  ].join('\n')

  it('parses ingredient lines and stops at the instructions heading', () => {
    const recipe = parseRecipeText(text, 'Test recipe')
    expect(recipe.dishName).toBe('Test recipe')
    expect(recipe.servings).toBe(1)
    expect(recipe.source).toBe('paste')
    expect(recipe.ingredients).toHaveLength(3)
    expect(recipe.ingredients[0]).toMatchObject({ name: 'whole milk', qty: 2, unit: 'cup' })
    expect(recipe.ingredients[1]).toMatchObject({ name: 'butter', note: 'softened' })
    expect(recipe.ingredients[2]).toMatchObject({ name: 'salt', unit: 'to_taste', qty: null })
  })

  it('records uncertainties for vague lines and defaulted servings', () => {
    const recipe = parseRecipeText(text)
    expect(recipe.uncertainties.some((u) => u.includes('Servings not stated'))).toBe(true)
    expect(recipe.uncertainties.some((u) => u.toLowerCase().includes('salt to taste'))).toBe(true)
  })

  it('flags recipes where no ingredients could be parsed', () => {
    const recipe = parseRecipeText('Instructions:\nJust eat it.')
    expect(recipe.ingredients).toHaveLength(0)
    expect(recipe.uncertainties.some((u) => u.includes('No ingredients could be parsed'))).toBe(true)
  })
})
