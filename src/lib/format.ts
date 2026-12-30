import type { AllergenTag, Condition, RecipeSource, Unit } from '../../shared/types'

export const ALLERGEN_LABELS: Record<AllergenTag, string> = {
  milk: 'Milk',
  egg: 'Egg',
  peanut: 'Peanut',
  treenut: 'Tree nuts',
  wheat: 'Wheat',
  gluten: 'Gluten',
  soy: 'Soy',
  fish: 'Fish',
  crustacean: 'Shellfish (crustacean)',
  mollusc: 'Shellfish (mollusc)',
  sesame: 'Sesame',
  other: 'Other allergen',
}

export const ALLERGEN_INLINE_LABELS: Record<AllergenTag, string> = {
  milk: 'milk',
  egg: 'egg',
  peanut: 'peanut',
  treenut: 'tree nut',
  wheat: 'wheat',
  gluten: 'gluten',
  soy: 'soy',
  fish: 'fish',
  crustacean: 'crustacean shellfish',
  mollusc: 'mollusc shellfish',
  sesame: 'sesame',
  other: 'other allergen',
}

export const CONDITION_LABELS: Record<Condition, string> = {
  diabetes: 'Diabetes',
  hypertension: 'Hypertension',
  lactose_intolerance: 'Lactose intolerance',
}

export const SOURCE_LABELS: Record<RecipeSource, string> = {
  url: 'URL',
  image: 'Image',
  dish: 'Dish name',
  paste: 'Pasted text',
  manual: 'Manual entry',
  demo: 'Demo recipe',
  barcode: 'Barcode',
}

export const UNIT_LABELS: Record<Unit, string> = {
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'L',
  cup: 'cup',
  tbsp: 'tbsp',
  tsp: 'tsp',
  piece: 'piece',
  clove: 'clove',
  slice: 'slice',
  can: 'can',
  pinch: 'pinch',
  splash: 'splash',
  to_taste: 'to taste',
  unknown: 'not convertible',
}

export function allergenLabel(tag: AllergenTag): string {
  return ALLERGEN_LABELS[tag] ?? tag
}

export function allergenInlineLabel(tag: string): string {
  return ALLERGEN_INLINE_LABELS[tag as AllergenTag] ?? tag
}

export function conditionLabel(condition: Condition): string {
  return CONDITION_LABELS[condition] ?? condition
}

export function sourceLabel(source: RecipeSource | undefined): string {
  if (!source) return 'Manual entry'
  return SOURCE_LABELS[source] ?? source
}

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(digits))
  return rounded.toLocaleString('en-US', { maximumFractionDigits: digits })
}

export function formatInt(value: number | null | undefined): string {
  return formatNumber(value, 0)
}

export function formatGrams(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${formatNumber(value, Math.abs(value) < 10 ? 1 : 0)} g`
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatCostDelta(delta: number | null | undefined): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '—'
  if (Math.abs(delta) < 0.005) return '$0.00'
  const amount = Math.abs(delta).toFixed(2)
  return delta < 0 ? `−$${amount}` : `+$${amount}`
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${formatNumber(value, digits)}%`
}

export function confidenceLevel(confidence: number): 'high' | 'medium' | 'low' {
  if (confidence >= 0.85) return 'high'
  if (confidence >= 0.7) return 'medium'
  return 'low'
}

export function confidenceLabel(confidence: number): string {
  const level = confidenceLevel(confidence)
  if (level === 'high') return 'High'
  if (level === 'medium') return 'Medium'
  return 'Unverified'
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function capitalize(text: string): string {
  if (!text) return text
  return text[0].toUpperCase() + text.slice(1)
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`)
}
