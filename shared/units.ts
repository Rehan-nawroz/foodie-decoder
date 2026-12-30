import type { CatalogItem, Unit } from './types'

const VOLUME_ML: Partial<Record<Unit, number>> = {
  ml: 1,
  l: 1000,
  cup: 240,
  tbsp: 15,
  tsp: 5,
  splash: 15,
}

const DEFAULT_PINCH_G = 0.4

function effectiveQty(qty: number | null, unit: Unit): number | null {
  if (qty !== null) {
    return Number.isFinite(qty) ? qty : null
  }
  if (unit === 'pinch' || unit === 'splash') return 1
  if (unit === 'to_taste') return 0
  return null
}

/**
 * Convert a recipe quantity to edible grams using catalog densities.
 * Returns null when the unit cannot be converted (the ingredient becomes UNKNOWN).
 */
export function convertToGrams(
  qty: number | null,
  unit: Unit,
  item?: CatalogItem | null,
): number | null {
  const q = effectiveQty(qty, unit)
  if (q === null) return null

  const density = item?.density ?? {}
  const gramsPerMl = density.ml ?? 1

  switch (unit) {
    case 'g':
      return q
    case 'kg':
      return q * 1000
    case 'ml':
      return q * gramsPerMl
    case 'l':
      return q * 1000 * gramsPerMl
    case 'cup':
    case 'tbsp':
    case 'tsp':
    case 'piece':
    case 'clove':
    case 'slice':
    case 'can': {
      const gramsPerUnit = density[unit]
      return typeof gramsPerUnit === 'number' ? q * gramsPerUnit : null
    }
    case 'pinch':
      return q * (density.pinch ?? DEFAULT_PINCH_G)
    case 'splash':
      return q * 15 * gramsPerMl
    case 'to_taste':
      return 0
    case 'unknown':
    default:
      return null
  }
}

/**
 * Convert a recipe quantity to millilitres (for ml-priced liquids).
 * Weight or count units go through grams using the catalog density.ml value.
 */
export function convertToMl(
  qty: number | null,
  unit: Unit,
  item?: CatalogItem | null,
): number | null {
  const volume = VOLUME_ML[unit]
  if (volume !== undefined) {
    const q = effectiveQty(qty, unit)
    return q === null ? null : q * volume
  }

  const grams = convertToGrams(qty, unit, item)
  if (grams === null) return null
  const gramsPerMl = item?.density?.ml ?? 1
  if (!gramsPerMl) return null
  return grams / gramsPerMl
}

/**
 * Convert a quantity to a count of pieces (for 'each'-priced items like lemons).
 * Falls back to grams / density.piece when the recipe uses weight or volume.
 */
export function countOf(
  qty: number | null,
  unit: Unit,
  item?: CatalogItem | null,
): number | null {
  if (unit === 'piece' || unit === 'clove' || unit === 'slice' || unit === 'can') {
    return effectiveQty(qty, unit)
  }
  const grams = convertToGrams(qty, unit, item)
  if (grams === null) return null
  const pieceGrams = item?.density?.piece
  if (!pieceGrams || pieceGrams <= 0) return null
  return grams / pieceGrams
}
