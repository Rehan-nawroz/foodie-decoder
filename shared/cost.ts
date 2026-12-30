import type {
  CatalogItem,
  CostBreakdown,
  CostLineItem,
  Household,
  PriceEntry,
  ResolvedIngredient,
  Unit,
} from './types'
import { convertToMl, countOf } from './units'

export interface IngredientCostResult {
  costUsd: number | null
  priced: boolean
  pantryStaple: boolean
  note?: string
}

function findPrice(item: CatalogItem, prices: PriceEntry[]): PriceEntry | undefined {
  if (!item.priceKey) return undefined
  return prices.find((p) => p.key === item.priceKey)
}

export function ingredientCost(
  item: CatalogItem | null,
  ingredient: { qty: number | null; unit: Unit },
  grams: number | null,
  prices: PriceEntry[],
): IngredientCostResult {
  if (!item) {
    return { costUsd: null, priced: false, pantryStaple: false, note: 'no catalog match' }
  }
  if (item.pantryStaple) {
    return { costUsd: 0, priced: true, pantryStaple: true, note: 'pantry staple — not priced' }
  }
  const price = findPrice(item, prices)
  if (!price) {
    return { costUsd: null, priced: false, pantryStaple: false, note: 'no price entry' }
  }
  if (grams === null) {
    return { costUsd: null, priced: false, pantryStaple: false, note: 'quantity could not be converted' }
  }

  let amount: number | null = null
  if (price.unit === 'g') {
    amount = grams
  } else if (price.unit === 'ml') {
    amount = convertToMl(ingredient.qty, ingredient.unit, item)
    if (amount === null) {
      const gramsPerMl = item.density?.ml ?? 1
      amount = gramsPerMl > 0 ? grams / gramsPerMl : null
    }
  } else {
    amount = countOf(ingredient.qty, ingredient.unit, item)
  }

  if (amount === null) {
    return { costUsd: null, priced: false, pantryStaple: false, note: 'unit could not be priced' }
  }
  return { costUsd: amount * price.priceUsd, priced: true, pantryStaple: false }
}

export function costFromGrams(
  item: CatalogItem | null,
  grams: number | null,
  prices: PriceEntry[],
): number | null {
  if (!item || grams === null) return null
  if (item.pantryStaple) return 0
  const price = findPrice(item, prices)
  if (!price) return null
  if (price.unit === 'g') return grams * price.priceUsd
  if (price.unit === 'ml') {
    const gramsPerMl = item.density?.ml ?? 1
    if (!gramsPerMl) return null
    return (grams / gramsPerMl) * price.priceUsd
  }
  const pieceGrams = item.density?.piece
  if (!pieceGrams) return null
  return (grams / pieceGrams) * price.priceUsd
}

export function computeCost(
  resolved: ResolvedIngredient[],
  household: Household,
  prices: PriceEntry[],
  servings: number,
): CostBreakdown {
  const lineItems: CostLineItem[] = []
  let recipeUsd = 0
  let pricedIngredientCount = 0
  let unpricedCount = 0
  let pantryStapleCount = 0

  for (const r of resolved) {
    const result = ingredientCost(r.item, r, r.grams, prices)
    if (result.pantryStaple) pantryStapleCount += 1
    else if (result.costUsd !== null) pricedIngredientCount += 1
    else unpricedCount += 1

    if (result.costUsd !== null && !result.pantryStaple) {
      recipeUsd += result.costUsd
    }

    lineItems.push({
      ingredientId: r.id,
      name: r.name,
      costUsd: result.costUsd,
      priced: result.priced,
      pantryStaple: result.pantryStaple,
      note: result.note,
    })
  }

  const safeServings = servings > 0 ? servings : 1
  const perServingUsd = recipeUsd / safeServings
  const householdMealUsd = perServingUsd * household.members.length
  const pctWeeklyBudgetForHouseholdMeal =
    household.weeklyBudgetUsd > 0 ? (householdMealUsd / household.weeklyBudgetUsd) * 100 : 0
  const mealsAffordablePerWeek =
    householdMealUsd > 0 && household.weeklyBudgetUsd > 0
      ? Math.floor(household.weeklyBudgetUsd / householdMealUsd)
      : 0

  return {
    recipeUsd,
    perServingUsd,
    householdMealUsd,
    pctWeeklyBudgetForHouseholdMeal,
    mealsAffordablePerWeek,
    pricedIngredientCount,
    unpricedCount,
    pantryStapleCount,
    lineItems,
  }
}
