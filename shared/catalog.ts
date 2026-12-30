import type {
  CatalogItem,
  NutrientValues,
  NormalizedFood,
  OverrideEntry,
  Recipe,
  ResolvedIngredient,
  UnresolvedReason,
} from './types'
import { THRESHOLDS } from './thresholds'
import { convertToGrams } from './units'

const NUTRIENT_KEYS: (keyof NutrientValues)[] = [
  'energyKcal',
  'proteinG',
  'fatG',
  'saturatedFatG',
  'carbsG',
  'fiberG',
  'sodiumMg',
  'totalSugarsG',
  'addedSugarsG',
]

export function emptyNutrients(): NutrientValues {
  return {
    energyKcal: null,
    proteinG: null,
    fatG: null,
    saturatedFatG: null,
    carbsG: null,
    fiberG: null,
    sodiumMg: null,
    totalSugarsG: null,
    addedSugarsG: null,
  }
}

export function normalizeName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function candidateNames(item: CatalogItem): string[] {
  return [item.id.replace(/_/g, ' '), item.name, ...item.synonyms].map(normalizeName)
}

export function findCatalogItem(nameOrId: string, catalog: CatalogItem[]): CatalogItem | null {
  const raw = nameOrId.trim()
  if (!raw) return null
  const idMatch = catalog.find((item) => item.id === raw)
  if (idMatch) return idMatch

  const q = normalizeName(raw)
  if (!q) return null

  for (const item of catalog) {
    if (candidateNames(item).includes(q)) return item
  }

  const qSingular = q.endsWith('s') ? q.slice(0, -1) : q
  for (const item of catalog) {
    for (const candidate of candidateNames(item)) {
      if (candidate === qSingular) return item
      if (candidate.endsWith('s') && candidate.slice(0, -1) === q) return item
    }
  }

  return null
}

export interface Per100gResult {
  per100g: NutrientValues
  source: 'override' | 'fdc'
  note?: string
  energySource?: NormalizedFood['energySource']
}

export function getPer100g(
  item: CatalogItem,
  fdcCache: Record<string, NormalizedFood>,
  overrides: Record<string, OverrideEntry>,
): Per100gResult | null {
  const override = overrides[item.id]
  if (override) {
    const per100g = emptyNutrients()
    for (const key of NUTRIENT_KEYS) {
      const value = override.per100g[key]
      per100g[key] = value === undefined ? null : value
    }
    return {
      per100g,
      source: 'override',
      note: override.note ? `${override.source} — ${override.note}` : override.source,
    }
  }

  if (item.fdcId !== undefined) {
    const cached = fdcCache[String(item.fdcId)]
    if (cached) {
      return {
        per100g: { ...cached.per100g },
        source: 'fdc',
        note: cached.description,
        energySource: cached.energySource,
      }
    }
  }

  return null
}

export function hasCompleteNutrition(per100g: NutrientValues | null): boolean {
  if (!per100g) return false
  if (
    per100g.energyKcal === null ||
    per100g.proteinG === null ||
    per100g.fatG === null ||
    per100g.carbsG === null ||
    per100g.sodiumMg === null
  ) {
    return false
  }
  return per100g.totalSugarsG !== null || per100g.addedSugarsG !== null
}

export function scaleNutrients(per100g: NutrientValues, grams: number): NutrientValues {
  const out = emptyNutrients()
  const factor = grams / 100
  for (const key of NUTRIENT_KEYS) {
    const value = per100g[key]
    out[key] = value === null ? null : value * factor
  }
  return out
}

export function resolveRecipe(
  recipe: Recipe,
  catalog: CatalogItem[],
  fdcCache: Record<string, NormalizedFood>,
  overrides: Record<string, OverrideEntry>,
): ResolvedIngredient[] {
  return recipe.ingredients.map((ingredient, index) => {
    const item = ingredient.catalogId
      ? (catalog.find((c) => c.id === ingredient.catalogId) ?? null)
      : findCatalogItem(ingredient.name, catalog)

    const nutrition = item ? getPer100g(item, fdcCache, overrides) : null
    const grams = item ? convertToGrams(ingredient.qty, ingredient.unit, item) : null
    const reasons: UnresolvedReason[] = []

    if (ingredient.unresolved === true) reasons.push('user_marked')
    if (!item) reasons.push('unmatched')
    if (item && (!nutrition || !hasCompleteNutrition(nutrition.per100g))) {
      reasons.push('missing_nutrition')
    }
    if (
      ingredient.confirmed !== true &&
      ingredient.confidence < THRESHOLDS.lowConfidence
    ) {
      reasons.push('low_confidence')
    }
    if (item && grams === null) reasons.push('unconvertible_unit')

    const nutrients =
      nutrition && grams !== null ? scaleNutrients(nutrition.per100g, grams) : null
    const lactoseGPer100g = item?.lactose_g_per_100g ?? null
    const lactoseG =
      grams !== null && lactoseGPer100g !== null
        ? (grams * lactoseGPer100g) / 100
        : null

    return {
      ...ingredient,
      id: ingredient.id ?? `ing-${index + 1}`,
      confidence: ingredient.confirmed === true ? 1 : ingredient.confidence,
      item,
      grams,
      per100g: nutrition?.per100g ?? null,
      nutrients,
      allergens: item?.allergens ?? [],
      traces: item?.mayContain ?? [],
      lactoseGPer100g,
      lactoseG,
      resolution: !item ? 'unresolved' : nutrition?.source === 'override' ? 'override' : 'catalog',
      resolutionNote: nutrition?.note,
      unresolved: reasons.length > 0,
      unresolvedReasons: reasons,
    }
  })
}
