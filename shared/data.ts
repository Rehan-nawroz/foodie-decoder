import type {
  AnalysisResult,
  CatalogItem,
  Household,
  NormalizedFood,
  OverrideEntry,
  PriceEntry,
  Recipe,
  SwapRule,
} from './types'
import ingredientsJson from '../data/ingredients.json'
import fdcCacheJson from '../data/fdc-cache.json'
import overridesJson from '../data/overrides.json'
import pricesJson from '../data/prices.json'
import swapsJson from '../data/swaps.json'
import { analyzeRecipe } from './engine'

export interface AppData {
  catalog: CatalogItem[]
  fdcCache: Record<string, NormalizedFood>
  overrides: Record<string, OverrideEntry>
  prices: PriceEntry[]
  swaps: SwapRule[]
}

let cached: AppData | null = null

export function loadDefaultData(): AppData {
  if (cached) return cached
  cached = {
    catalog: ingredientsJson as unknown as CatalogItem[],
    fdcCache: fdcCacheJson as unknown as Record<string, NormalizedFood>,
    overrides: overridesJson as unknown as Record<string, OverrideEntry>,
    prices: pricesJson as unknown as PriceEntry[],
    swaps: swapsJson as unknown as SwapRule[],
  }
  return cached
}

export function analyzeWithDefaults(recipe: Recipe, household: Household): AnalysisResult {
  return analyzeRecipe({ recipe, household, ...loadDefaultData() })
}
