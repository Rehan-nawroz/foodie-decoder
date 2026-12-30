import type { ParsedIngredient, Recipe, RecipeIngredient, Unit } from './types'

const UNICODE_FRACTIONS: Record<string, number> = {
  '¼': 0.25,
  '½': 0.5,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅕': 0.2,
  '⅖': 0.4,
  '⅗': 0.6,
  '⅘': 0.8,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
}

const FRACTION_CHARS = '¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞'

const UNIT_ALIASES: Record<string, Unit> = {
  c: 'cup',
  cup: 'cup',
  cups: 'cup',
  tbsp: 'tbsp',
  tbsps: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tsp: 'tsp',
  tsps: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  l: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  clove: 'clove',
  cloves: 'clove',
  slice: 'slice',
  slices: 'slice',
  can: 'can',
  cans: 'can',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  pinch: 'pinch',
  pinches: 'pinch',
  dash: 'pinch',
  splash: 'splash',
  splashes: 'splash',
  bunch: 'unknown',
  bunches: 'unknown',
  handful: 'unknown',
  handfuls: 'unknown',
  sprig: 'unknown',
  sprigs: 'unknown',
  stalk: 'unknown',
  stalks: 'unknown',
  head: 'unknown',
  heads: 'unknown',
}

function normalizeFractions(line: string): string {
  const mixedRegex = new RegExp(`(\\d+)\\s*([${FRACTION_CHARS}])`, 'g')
  const standaloneRegex = new RegExp(`[${FRACTION_CHARS}]`, 'g')
  return line
    .replace(mixedRegex, (_m, whole: string, frac: string) =>
      String(Number(whole) + UNICODE_FRACTIONS[frac]),
    )
    .replace(standaloneRegex, (ch) => ` ${UNICODE_FRACTIONS[ch]} `)
    .replace(/\s+/g, ' ')
    .trim()
}

function parseNumberToken(token: string): number | null {
  const t = token.trim()
  if (!t) return null
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (mixed) {
    const den = Number(mixed[3])
    if (!den) return null
    return Number(mixed[1]) + Number(mixed[2]) / den
  }
  const frac = t.match(/^(\d+)\/(\d+)$/)
  if (frac) {
    const den = Number(frac[2])
    if (!den) return null
    return Number(frac[1]) / den
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function cleanNameAndNote(input: string): { name: string; note?: string } {
  let text = input.trim()
  if (!text) return { name: '' }
  let note: string | undefined
  const commaIdx = text.indexOf(',')
  if (commaIdx >= 0) {
    note = text.slice(commaIdx + 1).trim() || undefined
    text = text.slice(0, commaIdx).trim()
  }
  const parenIdx = text.indexOf('(')
  if (parenIdx >= 0) {
    const closeIdx = text.indexOf(')', parenIdx)
    const inside = text.slice(parenIdx + 1, closeIdx >= 0 ? closeIdx : undefined).trim()
    if (inside && !note) note = inside
    text = text.slice(0, parenIdx).trim()
  }
  text = text
    .replace(/^of\s+/i, '')
    .replace(/[.;]+$/, '')
    .trim()
  return { name: text.toLowerCase(), note }
}

export function parseIngredientLine(rawInput: string): ParsedIngredient | null {
  const raw = rawInput.trim()
  if (!raw) return null
  if (raw.endsWith(':')) return null
  if (/^(ingredients?|method|instructions?|directions?|steps?|preparation)$/i.test(raw)) {
    return null
  }

  let line = raw
    .replace(/^[-•*]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .trim()
  line = normalizeFractions(line)

  const vague = line.match(/^(?:a|an)\s+(splash|pinch|dash)\s+(?:of\s+)?(.+)$/i)
  if (vague) {
    const word = vague[1].toLowerCase()
    const unit: Unit = word === 'dash' ? 'pinch' : (word as Unit)
    const cleaned = cleanNameAndNote(vague[2])
    if (!cleaned.name) return null
    return {
      raw,
      name: cleaned.name,
      qty: null,
      unit,
      confidence: 0.6,
      note: cleaned.note,
      uncertainty: `'${raw}' — quantity estimated`,
    }
  }

  const toTaste = line.match(/^(.+?)\s+to\s+taste$/i)
  if (toTaste) {
    const cleaned = cleanNameAndNote(toTaste[1])
    if (!cleaned.name) return null
    return {
      raw,
      name: cleaned.name,
      qty: null,
      unit: 'to_taste',
      confidence: 0.6,
      note: cleaned.note,
      uncertainty: `'${raw}' — quantity not specified`,
    }
  }

  const some = line.match(/^(?:some|a little|a bit of)\s+(.+)$/i)
  if (some) {
    const cleaned = cleanNameAndNote(some[1])
    if (!cleaned.name) return null
    return {
      raw,
      name: cleaned.name,
      qty: null,
      unit: 'unknown',
      confidence: 0.5,
      note: cleaned.note,
      uncertainty: `'${raw}' — quantity not specified`,
    }
  }

  const qtyRegex =
    /^((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d+(?:\.\d+)?))(?:\s*(?:-|–|—|to)\s*((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d+(?:\.\d+)?)))?\s*/
  const qtyMatch = line.match(qtyRegex)
  let qty: number | null = null
  let rangeUncertainty: string | undefined
  let rest = line
  let parenNote: string | undefined

  if (qtyMatch) {
    const a = parseNumberToken(qtyMatch[1])
    const b = qtyMatch[2] ? parseNumberToken(qtyMatch[2]) : null
    if (a !== null && b !== null) {
      qty = (a + b) / 2
      rangeUncertainty = `'${raw}' — quantity range ${qtyMatch[1]}–${qtyMatch[2]}, using midpoint`
    } else if (a !== null) {
      qty = a
    }
    rest = line.slice(qtyMatch[0].length).trim()
    const paren = rest.match(/^\(([^)]*)\)\s*/)
    if (paren) {
      parenNote = paren[1].trim() || undefined
      rest = rest.slice(paren[0].length).trim()
    }
  }

  let unit: Unit | null = null
  let namePart = rest
  if (rest) {
    const parts = rest.split(/\s+/)
    const firstToken = parts[0].replace(/\.$/, '')
    const others = parts.slice(1)
    let mapped: Unit | undefined
    if (firstToken === 'T') mapped = 'tbsp'
    else if (firstToken === 't') mapped = 'tsp'
    else mapped = UNIT_ALIASES[firstToken.toLowerCase()]
    if (mapped) {
      if (others.length === 0) return null
      unit = mapped
      namePart = others.join(' ')
    }
  }

  const cleaned = cleanNameAndNote(namePart)
  if (!cleaned.name) return null
  const note = cleaned.note ?? parenNote

  if (qty !== null) {
    return {
      raw,
      name: cleaned.name,
      qty,
      unit: unit ?? 'piece',
      confidence: unit ? 0.9 : 0.8,
      note,
      uncertainty: rangeUncertainty,
    }
  }

  return {
    raw,
    name: cleaned.name,
    qty: null,
    unit: unit ?? 'unknown',
    confidence: 0.5,
    note,
    uncertainty: `'${raw}' — no quantity found; please edit`,
  }
}

export function parseRecipeText(text: string, dishName = 'Parsed recipe'): Recipe {
  const lines = text.split(/\r?\n/)
  const ingredients: RecipeIngredient[] = []
  const uncertainties: string[] = []

  for (const line of lines) {
    const t = line.trim()
    if (!t) continue
    if (/^(instructions?|directions?|method|steps?|preparation)\b/i.test(t)) break
    if (/^ingredients?:?$/i.test(t)) continue
    if (/^for the\b.*:$/i.test(t)) continue

    const parsed = parseIngredientLine(t)
    if (!parsed) continue
    ingredients.push({
      id: `ing-${ingredients.length + 1}`,
      raw: parsed.raw,
      name: parsed.name,
      qty: parsed.qty,
      unit: parsed.unit,
      confidence: parsed.confidence,
      note: parsed.note,
    })
    if (parsed.uncertainty) uncertainties.push(parsed.uncertainty)
  }

  if (ingredients.length === 0) {
    uncertainties.push('No ingredients could be parsed — try manual entry.')
  } else {
    uncertainties.push('Servings not stated — defaulted to 1; please edit.')
  }

  return {
    dishName,
    servings: 1,
    ingredients,
    uncertainties,
    source: 'paste',
  }
}
