import type {
  AllergenTag,
  CatalogItem,
  Household,
  Member,
  PriceEntry,
  ResolvedIngredient,
  SwapRule,
  SwapSuggestion,
} from './types'
import { costFromGrams } from './cost'
import { convertToGrams } from './units'

interface RankedSuggestion {
  suggestion: SwapSuggestion
  priority: number
  order: number
}

function conflictReason(
  prefix: 'adds' | 'still contains' | 'may contain',
  tags: AllergenTag[],
  members: Member[],
): string | undefined {
  for (const tag of tags) {
    const affected = members.filter((m) => m.allergies.includes(tag))
    if (affected.length > 0) {
      const names = affected.map((m) => m.name).join(', ')
      const verb = affected.length === 1 ? 'has' : 'have'
      return `Not suitable — ${prefix} ${tag} (${names} ${verb} a ${tag} allergy)`
    }
  }
  return undefined
}

function householdAllergySet(household: Household): Set<AllergenTag> {
  const set = new Set<AllergenTag>()
  for (const member of household.members) {
    for (const tag of member.allergies) set.add(tag)
  }
  return set
}

function swappedGrams(
  ingredient: ResolvedIngredient,
  rule: SwapRule,
  toItem: CatalogItem,
): number | null {
  if (ingredient.qty !== null) {
    const converted = convertToGrams(ingredient.qty * rule.qtyFactor, ingredient.unit, toItem)
    if (converted !== null) return converted
  }
  if (ingredient.grams !== null) return ingredient.grams * rule.qtyFactor
  return null
}

export function suggestSwaps(
  resolved: ResolvedIngredient[],
  household: Household,
  catalog: CatalogItem[],
  prices: PriceEntry[],
  rules: SwapRule[],
): SwapSuggestion[] {
  const allergies = householdAllergySet(household)
  const ranked: RankedSuggestion[] = []
  let order = 0

  for (const ingredient of resolved) {
    const item = ingredient.item
    if (!item) continue

    for (const rule of rules) {
      if (!rule.fromCatalogIds.includes(item.id)) continue

      if (rule.suitableFor && rule.suitableFor.length > 0) {
        const hasCondition = household.members.some((m) =>
          m.conditions.some((c) => rule.suitableFor!.includes(c)),
        )
        if (!hasCondition) continue
      }

      const toItem = catalog.find((c) => c.id === rule.toCatalogId)
      if (!toItem) continue

      const newGrams = swappedGrams(ingredient, rule, toItem)
      const oldCostUsd = costFromGrams(item, ingredient.grams, prices)
      const newCostUsd = costFromGrams(toItem, newGrams, prices)
      const costDeltaUsd =
        oldCostUsd !== null && newCostUsd !== null ? newCostUsd - oldCostUsd : null

      const addedConflict = conflictReason('adds', rule.adds, household.members)
      const retainedConflict = rule.notSuitableFor
        ? conflictReason('still contains', rule.notSuitableFor, household.members)
        : undefined
      const undeclaredAllergens = toItem.allergens.filter(
        (tag) => !rule.adds.includes(tag) && !(rule.notSuitableFor ?? []).includes(tag),
      )
      const targetConflict = conflictReason('adds', undeclaredAllergens, household.members)
      const traceConflict = conflictReason('may contain', toItem.mayContain ?? [], household.members)
      const blockedReason = addedConflict ?? retainedConflict ?? targetConflict ?? traceConflict

      ranked.push({
        suggestion: {
          ruleId: rule.id,
          ingredientId: ingredient.id,
          ingredientName: ingredient.name,
          label: rule.label,
          note: rule.note,
          qtyFactor: rule.qtyFactor,
          fromCatalogId: item.id,
          toCatalogId: toItem.id,
          toName: toItem.name,
          removes: rule.removes,
          adds: rule.adds,
          oldCostUsd,
          newCostUsd,
          costDeltaUsd,
          status: blockedReason ? 'blocked' : 'recommended',
          blockedReason,
        },
        priority: rule.priority,
        order: order++,
      })
    }
  }

  ranked.sort((a, b) => {
    const aBlocked = a.suggestion.status === 'blocked' ? 1 : 0
    const bBlocked = b.suggestion.status === 'blocked' ? 1 : 0
    if (aBlocked !== bBlocked) return aBlocked - bBlocked

    const aAllergy = a.suggestion.removes.some((tag) => allergies.has(tag as AllergenTag)) ? 0 : 1
    const bAllergy = b.suggestion.removes.some((tag) => allergies.has(tag as AllergenTag)) ? 0 : 1
    if (aAllergy !== bAllergy) return aAllergy - bAllergy

    const aDelta = a.suggestion.costDeltaUsd
    const bDelta = b.suggestion.costDeltaUsd
    if (aDelta !== null && bDelta !== null && aDelta !== bDelta) return aDelta - bDelta
    if (aDelta === null && bDelta !== null) return 1
    if (aDelta !== null && bDelta === null) return -1

    if (a.priority !== b.priority) return a.priority - b.priority
    return a.order - b.order
  })

  return ranked.map((r) => r.suggestion)
}
