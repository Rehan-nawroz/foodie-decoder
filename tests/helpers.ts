import type {
  AllergenTag,
  CatalogItem,
  Condition,
  Household,
  Member,
  NormalizedFood,
  NutrientValues,
  OverrideEntry,
  PriceEntry,
  Recipe,
  RecipeIngredient,
  SwapRule,
  Unit,
} from '../shared/types'

export interface TestData {
  catalog: CatalogItem[]
  fdcCache: Record<string, NormalizedFood>
  overrides: Record<string, OverrideEntry>
  prices: PriceEntry[]
  swaps: SwapRule[]
}

export function complete(overrides: Partial<NutrientValues> = {}): NutrientValues {
  return {
    energyKcal: 0,
    proteinG: 0,
    fatG: 0,
    saturatedFatG: 0,
    carbsG: 0,
    fiberG: 0,
    sodiumMg: 0,
    totalSugarsG: 0,
    addedSugarsG: 0,
    ...overrides,
  }
}

export function item(partial: Partial<CatalogItem> & { id: string; name: string }): CatalogItem {
  return {
    synonyms: [],
    allergens: [],
    density: { cup: 240, tbsp: 15, tsp: 5, piece: 50, ml: 1 },
    ...partial,
  }
}

export function food(
  fdcId: number,
  per100g: Partial<NutrientValues>,
  description = 'Test food',
): NormalizedFood {
  return {
    fdcId,
    description,
    dataType: 'SR Legacy',
    per100g: complete(per100g),
    energySource: '1008',
    portions: [],
    fetchedAt: '2026-12-30T00:00:00.000Z',
  }
}

export function price(key: string, unit: PriceEntry['unit'], priceUsd: number): PriceEntry {
  return { key, label: key, unit, priceUsd, source: 'estimate', asOf: '2026-11' }
}

export function member(
  id: string,
  name: string,
  allergies: AllergenTag[] = [],
  conditions: Condition[] = [],
): Member {
  return { id, name, allergies, conditions }
}

export function household(members: Member[], weeklyBudgetUsd = 44): Household {
  return { members, weeklyBudgetUsd }
}

export function ingredient(
  name: string,
  qty: number | null,
  unit: Unit,
  extra: Partial<RecipeIngredient> = {},
): RecipeIngredient {
  return {
    raw: `${qty ?? ''} ${unit} ${name}`.trim(),
    name,
    qty,
    unit,
    confidence: 0.95,
    ...extra,
  }
}

export function recipe(
  ingredients: RecipeIngredient[],
  servings = 1,
  dishName = 'Test dish',
): Recipe {
  return { dishName, servings, ingredients, uncertainties: [] }
}

export function buildTestData(): TestData {
  const catalog: CatalogItem[] = [
    item({
      id: 'milk',
      name: 'Milk',
      synonyms: ['milk', 'whole milk'],
      allergens: ['milk'],
      lactose: 'high',
      lactose_g_per_100g: 4.8,
      fdcId: 1,
      density: { cup: 240, tbsp: 15.2, tsp: 5, ml: 1 },
      priceKey: 'milk',
    }),
    item({
      id: 'butter',
      name: 'Butter',
      synonyms: ['butter'],
      allergens: ['milk'],
      lactose: 'low',
      lactose_g_per_100g: 0.6,
      fdcId: 2,
      density: { tbsp: 14.2, cup: 227 },
      priceKey: 'butter',
    }),
    item({
      id: 'ghee',
      name: 'Ghee',
      allergens: ['milk'],
      lactose: 'none',
      lactose_g_per_100g: 0,
      fdcId: 3,
      density: { tbsp: 13.6 },
      priceKey: 'ghee',
    }),
    item({
      id: 'lactose_free_milk',
      name: 'Lactose-free milk',
      synonyms: ['lactose-free milk', 'lactose free milk'],
      allergens: ['milk'],
      lactose: 'none',
      lactose_g_per_100g: 0,
      fdcId: 4,
      density: { cup: 245, ml: 1 },
      priceKey: 'lactose_free_milk',
    }),
    item({
      id: 'egg',
      name: 'Egg',
      synonyms: ['egg', 'eggs', 'large egg', 'whole egg'],
      allergens: ['egg'],
      fdcId: 38,
      density: { piece: 50, cup: 243 },
      priceKey: 'egg',
    }),
    item({
      id: 'mystery_dairy',
      name: 'Mystery dairy',
      allergens: ['milk'],
      lactose: 'low',
      fdcId: 5,
      density: { cup: 240 },
    }),
    item({
      id: 'peanut_butter',
      name: 'Peanut butter',
      synonyms: ['peanut butter'],
      allergens: ['peanut'],
      fdcId: 6,
      density: { tbsp: 16, cup: 258 },
      priceKey: 'peanut_butter',
    }),
    item({
      id: 'trail_mix',
      name: 'Trail mix',
      allergens: ['treenut'],
      mayContain: ['peanut'],
      fdcId: 7,
      density: { cup: 150 },
    }),
    item({
      id: 'peanut_candy',
      name: 'Peanut candy',
      allergens: ['peanut'],
      mayContain: ['peanut'],
      fdcId: 37,
      density: { piece: 20 },
    }),
    item({
      id: 'sugar',
      name: 'Sugar',
      synonyms: ['sugar'],
      fdcId: 8,
      density: { cup: 200, tbsp: 12.6, tsp: 4.2 },
      priceKey: 'sugar',
    }),
    item({
      id: 'salt',
      name: 'Salt',
      synonyms: ['salt'],
      fdcId: 9,
      density: { tsp: 6 },
      pantryStaple: true,
    }),
    item({
      id: 'flour',
      name: 'Flour',
      allergens: ['wheat', 'gluten'],
      fdcId: 10,
      density: { cup: 125, tbsp: 8 },
      priceKey: 'flour',
    }),
    item({
      id: 'soy_sauce',
      name: 'Soy sauce',
      allergens: ['soy', 'wheat', 'gluten'],
      fdcId: 11,
      density: { tbsp: 18, ml: 1.1 },
      priceKey: 'soy_sauce',
    }),
    item({
      id: 'coconut_aminos',
      name: 'Coconut aminos',
      fdcId: 36,
      density: { tbsp: 18, ml: 1.1 },
      priceKey: 'coconut_aminos',
    }),
    item({
      id: 'tofu',
      name: 'Firm tofu',
      synonyms: ['tofu'],
      allergens: ['soy'],
      fdcId: 12,
      density: { piece: 100 },
      priceKey: 'tofu',
    }),
    item({
      id: 'apple',
      name: 'Apple',
      synonyms: ['apple', 'apples'],
      fdcId: 13,
      density: { piece: 180, cup: 125 },
      priceKey: 'apple',
    }),
    item({
      id: 'mystery_leaf',
      name: 'Mystery leaf',
      fdcId: 14,
      density: {},
    }),
    item({
      id: 'no_sodium_food',
      name: 'No sodium food',
      fdcId: 15,
      density: { piece: 100 },
    }),
    item({
      id: 'syrup',
      name: 'Syrup',
      fdcId: 16,
      density: { tbsp: 20 },
      priceKey: 'syrup',
    }),
    item({
      id: 'starch',
      name: 'Starch',
      fdcId: 17,
      density: { tbsp: 10 },
      priceKey: 'starch',
    }),
    item({
      id: 'juice',
      name: 'Juice',
      fdcId: 18,
      density: { cup: 240, ml: 1 },
      priceKey: 'juice',
    }),
    item({
      id: 'broth',
      name: 'Broth',
      fdcId: 19,
      density: { cup: 240, ml: 1 },
      priceKey: 'broth',
    }),
    item({
      id: 'broth_459',
      name: 'Broth 459',
      fdcId: 39,
      density: { cup: 240, ml: 1 },
      priceKey: 'broth',
    }),
    item({
      id: 'broth_high',
      name: 'Broth high',
      fdcId: 40,
      density: { cup: 240, ml: 1 },
      priceKey: 'broth',
    }),
    item({
      id: 'olive_oil',
      name: 'Olive oil',
      synonyms: ['olive oil'],
      fdcId: 20,
      density: { tbsp: 10, cup: 218, ml: 0.92 },
      priceKey: 'olive_oil',
    }),
    item({
      id: 'vegetable_oil',
      name: 'Vegetable oil',
      synonyms: ['vegetable oil'],
      fdcId: 21,
      density: { tbsp: 10, cup: 218, ml: 0.92 },
      priceKey: 'vegetable_oil',
    }),
    item({
      id: 'soy_milk',
      name: 'Soy milk',
      allergens: ['soy'],
      fdcId: 22,
      density: { cup: 243, ml: 1 },
      priceKey: 'soy_milk',
    }),
    item({
      id: 'oat_milk',
      name: 'Oat milk',
      mayContain: ['gluten'],
      fdcId: 23,
      density: { cup: 240, ml: 1 },
      priceKey: 'oat_milk',
    }),
    item({
      id: 'heavy_cream',
      name: 'Heavy cream',
      allergens: ['milk'],
      lactose: 'high',
      lactose_g_per_100g: 3.0,
      fdcId: 24,
      density: { cup: 238, ml: 1 },
      priceKey: 'heavy_cream',
    }),
    item({
      id: 'coconut_milk',
      name: 'Coconut milk',
      allergens: ['treenut'],
      fdcId: 25,
      density: { cup: 240, ml: 1 },
      priceKey: 'coconut_milk',
    }),
    item({
      id: 'peanut',
      name: 'Peanuts',
      allergens: ['peanut'],
      fdcId: 26,
      density: { cup: 146 },
      priceKey: 'peanut',
    }),
    item({
      id: 'chickpeas',
      name: 'Chickpeas',
      fdcId: 27,
      density: { cup: 164 },
      priceKey: 'chickpeas',
    }),
    item({
      id: 'hummus',
      name: 'Hummus',
      allergens: ['sesame'],
      fdcId: 28,
      density: { cup: 246, tbsp: 15 },
      priceKey: 'hummus',
    }),
    item({
      id: 'white_beans',
      name: 'White beans',
      fdcId: 29,
      density: { cup: 179 },
      priceKey: 'white_beans',
    }),
    item({
      id: 'tahini',
      name: 'Tahini',
      allergens: ['sesame'],
      fdcId: 30,
      density: { tbsp: 15 },
      priceKey: 'tahini',
    }),
    item({
      id: 'sunflower_seed_butter',
      name: 'Sunflower seed butter',
      fdcId: 31,
      density: { tbsp: 16 },
      priceKey: 'sunflower_seed_butter',
    }),
    item({
      id: 'dried_herbs',
      name: 'Dried herbs',
      fdcId: 32,
      density: { tsp: 1 },
      priceKey: 'dried_herbs',
    }),
    item({
      id: 'pasta',
      name: 'Pasta',
      allergens: ['wheat', 'gluten'],
      fdcId: 33,
      density: { cup: 100 },
      priceKey: 'pasta',
    }),
    item({
      id: 'gluten_free_pasta',
      name: 'Gluten-free pasta',
      fdcId: 34,
      density: { cup: 105 },
      priceKey: 'gluten_free_pasta',
    }),
    item({
      id: 'cost_item',
      name: 'Cost item',
      fdcId: 35,
      density: { cup: 100 },
      priceKey: 'cost_item',
    }),
  ]

  const fdcCache: Record<string, NormalizedFood> = {
    '1': food(1, { energyKcal: 60, proteinG: 3.2, fatG: 3.3, saturatedFatG: 2.0, carbsG: 4.8, fiberG: 0, sodiumMg: 40, totalSugarsG: 4.8, addedSugarsG: 0 }),
    '2': food(2, { energyKcal: 717, proteinG: 0.85, fatG: 81, saturatedFatG: 51, carbsG: 0.06, fiberG: 0, sodiumMg: 11, totalSugarsG: 0.06, addedSugarsG: 0 }),
    '3': food(3, { energyKcal: 900, proteinG: 0, fatG: 100, saturatedFatG: 62, carbsG: 0, fiberG: 0, sodiumMg: 2, totalSugarsG: 0, addedSugarsG: 0 }),
    '4': food(4, { energyKcal: 62, proteinG: 3.3, fatG: 3.3, saturatedFatG: 2.1, carbsG: 5, fiberG: 0, sodiumMg: 45, totalSugarsG: 5, addedSugarsG: 0 }),
    '5': food(5, { energyKcal: 100, proteinG: 5, fatG: 6, saturatedFatG: 4, carbsG: 5, fiberG: 0, sodiumMg: 50, totalSugarsG: 5, addedSugarsG: 0 }),
    '6': food(6, { energyKcal: 588, proteinG: 25, fatG: 50, saturatedFatG: 10, carbsG: 20, fiberG: 6, sodiumMg: 430, totalSugarsG: 9, addedSugarsG: 0 }),
    '7': food(7, { energyKcal: 500, proteinG: 8, fatG: 20, saturatedFatG: 3, carbsG: 65, fiberG: 2, sodiumMg: 600, totalSugarsG: 5, addedSugarsG: 2 }),
    '37': food(37, { energyKcal: 500, proteinG: 8, fatG: 20, saturatedFatG: 3, carbsG: 65, fiberG: 2, sodiumMg: 200, totalSugarsG: 30, addedSugarsG: 25 }),
    '38': food(38, { energyKcal: 143, proteinG: 12.6, fatG: 9.5, saturatedFatG: 3.1, carbsG: 0.7, fiberG: 0, sodiumMg: 142, totalSugarsG: 0.4, addedSugarsG: 0 }),
    '8': food(8, { energyKcal: 387, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 100, fiberG: 0, sodiumMg: 0, totalSugarsG: 100, addedSugarsG: 100 }),
    '9': food(9, { energyKcal: 0, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 0, fiberG: 0, sodiumMg: 38758, totalSugarsG: 0, addedSugarsG: 0 }),
    '10': food(10, { energyKcal: 364, proteinG: 10.3, fatG: 1, saturatedFatG: 0.15, carbsG: 76.3, fiberG: 2.7, sodiumMg: 2, totalSugarsG: 0.3, addedSugarsG: 0 }),
    '11': food(11, { energyKcal: 53, proteinG: 8, fatG: 0, saturatedFatG: 0, carbsG: 4.9, fiberG: 0, sodiumMg: 5493, totalSugarsG: 0, addedSugarsG: 0 }),
    '36': food(36, { energyKcal: 100, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 20, fiberG: 0, sodiumMg: 2100, totalSugarsG: 20, addedSugarsG: 0 }),
    '12': food(12, { energyKcal: 144, proteinG: 17.3, fatG: 8.7, saturatedFatG: 1.3, carbsG: 2.8, fiberG: 2.3, sodiumMg: 14, totalSugarsG: 0.6, addedSugarsG: 0 }),
    '13': food(13, { energyKcal: 52, proteinG: 0.3, fatG: 0.2, saturatedFatG: 0, carbsG: 14, fiberG: 2.4, sodiumMg: 1, totalSugarsG: 10, addedSugarsG: 0 }),
    '14': food(14, { energyKcal: 20, proteinG: 2, fatG: 0.3, saturatedFatG: 0, carbsG: 3, fiberG: 1.5, sodiumMg: 20, totalSugarsG: 0.5, addedSugarsG: 0 }),
    '15': food(15, { energyKcal: 100, proteinG: 5, fatG: 3, saturatedFatG: 1, carbsG: 10, fiberG: 1, sodiumMg: null, totalSugarsG: 2, addedSugarsG: 0 }),
    '16': food(16, { energyKcal: 260, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 50, fiberG: 0, sodiumMg: 10, totalSugarsG: 50, addedSugarsG: 50 }),
    '17': food(17, { energyKcal: 400, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 100, fiberG: 0, sodiumMg: 0, totalSugarsG: 0, addedSugarsG: 0 }),
    '18': food(18, { energyKcal: 60, proteinG: 0, fatG: 0, saturatedFatG: 0, carbsG: 15, fiberG: 0, sodiumMg: 5, totalSugarsG: 15, addedSugarsG: null }),
    '19': food(19, { energyKcal: 5, proteinG: 1, fatG: 0, saturatedFatG: 0, carbsG: 0, fiberG: 0, sodiumMg: 460, totalSugarsG: 0, addedSugarsG: 0 }),
    '39': food(39, { energyKcal: 5, proteinG: 1, fatG: 0, saturatedFatG: 0, carbsG: 0, fiberG: 0, sodiumMg: 459, totalSugarsG: 0, addedSugarsG: 0 }),
    '40': food(40, { energyKcal: 5, proteinG: 1, fatG: 0, saturatedFatG: 0, carbsG: 0, fiberG: 0, sodiumMg: 1000, totalSugarsG: 0, addedSugarsG: 0 }),
    '20': food(20, { energyKcal: 884, proteinG: 0, fatG: 100, saturatedFatG: 14, carbsG: 0, fiberG: 0, sodiumMg: 2, totalSugarsG: 0, addedSugarsG: 0 }),
    '21': food(21, { energyKcal: 884, proteinG: 0, fatG: 100, saturatedFatG: 14, carbsG: 0, fiberG: 0, sodiumMg: 2, totalSugarsG: 0, addedSugarsG: 0 }),
    '22': food(22, { energyKcal: 54, proteinG: 3.3, fatG: 1.8, saturatedFatG: 0.2, carbsG: 6, fiberG: 0.6, sodiumMg: 51, totalSugarsG: 4, addedSugarsG: 0 }),
    '23': food(23, { energyKcal: 45, proteinG: 1, fatG: 1.5, saturatedFatG: 0.2, carbsG: 6.7, fiberG: 0.8, sodiumMg: 40, totalSugarsG: 4, addedSugarsG: 0 }),
    '24': food(24, { energyKcal: 340, proteinG: 2.8, fatG: 36, saturatedFatG: 23, carbsG: 2.8, fiberG: 0, sodiumMg: 38, totalSugarsG: 2.9, addedSugarsG: 0 }),
    '25': food(25, { energyKcal: 230, proteinG: 2.3, fatG: 24, saturatedFatG: 21, carbsG: 5.5, fiberG: 2.2, sodiumMg: 15, totalSugarsG: 3.3, addedSugarsG: 0 }),
    '26': food(26, { energyKcal: 587, proteinG: 25, fatG: 50, saturatedFatG: 7, carbsG: 21, fiberG: 8, sodiumMg: 18, totalSugarsG: 4.7, addedSugarsG: 0 }),
    '27': food(27, { energyKcal: 164, proteinG: 8.9, fatG: 2.6, saturatedFatG: 0.27, carbsG: 27.4, fiberG: 7.6, sodiumMg: 7, totalSugarsG: 4.8, addedSugarsG: 0 }),
    '28': food(28, { energyKcal: 166, proteinG: 7.9, fatG: 9.6, saturatedFatG: 1.4, carbsG: 14.3, fiberG: 6, sodiumMg: 379, totalSugarsG: 0.3, addedSugarsG: 0 }),
    '29': food(29, { energyKcal: 139, proteinG: 9.7, fatG: 0.35, saturatedFatG: 0.1, carbsG: 25, fiberG: 6.3, sodiumMg: 2, totalSugarsG: 0.3, addedSugarsG: 0 }),
    '30': food(30, { energyKcal: 595, proteinG: 17, fatG: 54, saturatedFatG: 7.5, carbsG: 21, fiberG: 9.3, sodiumMg: 115, totalSugarsG: 0.5, addedSugarsG: 0 }),
    '31': food(31, { energyKcal: 617, proteinG: 21, fatG: 56, saturatedFatG: 4.5, carbsG: 17, fiberG: 5, sodiumMg: 3, totalSugarsG: 6, addedSugarsG: 0 }),
    '32': food(32, { energyKcal: 265, proteinG: 9, fatG: 4.3, saturatedFatG: 1.6, carbsG: 69, fiberG: 42.5, sodiumMg: 25, totalSugarsG: 4, addedSugarsG: 0 }),
    '33': food(33, { energyKcal: 371, proteinG: 13, fatG: 1.5, saturatedFatG: 0.28, carbsG: 74.7, fiberG: 3.2, sodiumMg: 6, totalSugarsG: 2.7, addedSugarsG: 0 }),
    '34': food(34, { energyKcal: 357, proteinG: 7, fatG: 1.5, saturatedFatG: 0.3, carbsG: 79, fiberG: 3, sodiumMg: 10, totalSugarsG: 1, addedSugarsG: 0 }),
    '35': food(35, { energyKcal: 100, proteinG: 1, fatG: 1, saturatedFatG: 0, carbsG: 20, fiberG: 0, sodiumMg: 10, totalSugarsG: 2, addedSugarsG: 0 }),
  }

  const prices: PriceEntry[] = [
    price('milk', 'ml', 4.187 / 3785.41),
    price('butter', 'g', 0.01),
    price('ghee', 'g', 0.02),
    price('lactose_free_milk', 'ml', 0.003),
    price('peanut_butter', 'g', 0.006),
    price('sugar', 'g', 0.002),
    price('flour', 'g', 0.002),
    price('soy_sauce', 'ml', 0.008),
    price('coconut_aminos', 'ml', 0.02),
    price('tofu', 'g', 0.006),
    price('apple', 'each', 0.75),
    price('egg', 'each', 0.19175),
    price('syrup', 'g', 0.004),
    price('starch', 'g', 0.002),
    price('juice', 'ml', 0.002),
    price('broth', 'ml', 0.001),
    price('olive_oil', 'g', 0.02),
    price('vegetable_oil', 'g', 0.015),
    price('soy_milk', 'ml', 0.0015),
    price('oat_milk', 'ml', 0.002),
    price('heavy_cream', 'ml', 0.01),
    price('coconut_milk', 'ml', 0.005),
    price('peanut', 'g', 0.005),
    price('chickpeas', 'g', 0.004),
    price('hummus', 'g', 0.012),
    price('white_beans', 'g', 0.004),
    price('tahini', 'g', 0.01),
    price('sunflower_seed_butter', 'g', 0.012),
    price('dried_herbs', 'g', 0.05),
    price('pasta', 'g', 0.004),
    price('gluten_free_pasta', 'g', 0.009),
    price('cost_item', 'g', 0.0155),
  ]

  const swaps: SwapRule[] = [
    { id: 'butter_to_olive_oil', fromCatalogIds: ['butter'], toCatalogId: 'olive_oil', qtyFactor: 0.8, removes: ['milk'], adds: [], label: 'Swap butter → olive oil', note: 'Use ~0.8 tbsp oil per 1 tbsp butter.', priority: 10 },
    { id: 'butter_to_vegetable_oil', fromCatalogIds: ['butter'], toCatalogId: 'vegetable_oil', qtyFactor: 0.8, removes: ['milk'], adds: [], label: 'Swap butter → vegetable oil', note: 'Use ~0.8 tbsp oil per 1 tbsp butter.', priority: 12 },
    { id: 'ghee_to_vegetable_oil', fromCatalogIds: ['ghee'], toCatalogId: 'vegetable_oil', qtyFactor: 1, removes: ['milk'], adds: [], label: 'Swap ghee → vegetable oil', note: '1:1 by volume.', priority: 14 },
    { id: 'milk_to_oat_milk', fromCatalogIds: ['milk'], toCatalogId: 'oat_milk', qtyFactor: 1, removes: ['milk'], adds: [], label: 'Swap milk → oat milk', note: '1:1; oats may carry gluten cross-contact.', priority: 20 },
    { id: 'milk_to_soy_milk', fromCatalogIds: ['milk'], toCatalogId: 'soy_milk', qtyFactor: 1, removes: ['milk'], adds: ['soy'], label: 'Swap milk → soy milk', note: '1:1; contains soy.', priority: 22 },
    { id: 'milk_to_lactose_free_milk', fromCatalogIds: ['milk'], toCatalogId: 'lactose_free_milk', qtyFactor: 1, removes: ['lactose'], adds: [], suitableFor: ['lactose_intolerance'], notSuitableFor: ['milk'], label: 'Swap milk → lactose-free milk', note: 'Lactose intolerance only — still contains milk protein.', priority: 24 },
    { id: 'heavy_cream_to_coconut_milk', fromCatalogIds: ['heavy_cream'], toCatalogId: 'coconut_milk', qtyFactor: 1, removes: ['milk'], adds: ['treenut'], label: 'Swap heavy cream → coconut milk', note: '1:1; adds coconut flavor.', priority: 30 },
    { id: 'peanut_butter_to_sunflower_seed_butter', fromCatalogIds: ['peanut_butter'], toCatalogId: 'sunflower_seed_butter', qtyFactor: 1, removes: ['peanut'], adds: [], label: 'Swap peanut butter → sunflower seed butter', note: '1:1; check the label for cross-contact.', priority: 32 },
    { id: 'peanuts_to_chickpeas', fromCatalogIds: ['peanut'], toCatalogId: 'chickpeas', qtyFactor: 1, removes: ['peanut'], adds: [], label: 'Swap peanuts → roasted chickpeas', note: '1:1 by weight.', priority: 34 },
    { id: 'soy_sauce_to_coconut_aminos', fromCatalogIds: ['soy_sauce'], toCatalogId: 'coconut_aminos', qtyFactor: 1, removes: ['soy', 'wheat', 'gluten'], adds: [], label: 'Swap soy sauce → coconut aminos', note: '1:1; sweeter and usually more expensive.', priority: 40 },
    { id: 'pasta_to_gluten_free_pasta', fromCatalogIds: ['pasta'], toCatalogId: 'gluten_free_pasta', qtyFactor: 1, removes: ['wheat', 'gluten'], adds: [], label: 'Swap pasta → gluten-free pasta', note: '1:1 by dry weight.', priority: 50 },
    { id: 'sugar_halve', fromCatalogIds: ['sugar'], toCatalogId: 'sugar', qtyFactor: 0.5, removes: [], adds: [], label: 'Halve the sugar', note: 'Use half the sugar.', priority: 60 },
    { id: 'salt_to_dried_herbs', fromCatalogIds: ['salt'], toCatalogId: 'dried_herbs', qtyFactor: 1, removes: [], adds: [], label: 'Swap salt → herbs, lemon, or vinegar', note: 'Lowers sodium.', priority: 64 },
    { id: 'tahini_to_sunflower_seed_butter', fromCatalogIds: ['tahini'], toCatalogId: 'sunflower_seed_butter', qtyFactor: 1, removes: ['sesame'], adds: [], label: 'Swap tahini → thinned sunflower seed butter', note: '1:1; thin with water.', priority: 70 },
    { id: 'hummus_to_white_beans', fromCatalogIds: ['hummus'], toCatalogId: 'white_beans', qtyFactor: 1, removes: ['sesame'], adds: [], label: 'Swap hummus → white bean dip', note: '1:1 by weight.', priority: 72 },
  ]

  return { catalog, fdcCache, overrides: {}, prices, swaps }
}
