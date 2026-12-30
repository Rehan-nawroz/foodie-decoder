import { z } from 'zod'
import type { ExtractedIngredient, ExtractedRecipe } from '../../shared/api'
import { UNITS, type Unit } from '../../shared/types'

export interface LlmConfig {
  apiKey: string
  baseUrl: string
  model: string
  timeoutMs: number
}

export type LlmErrorCode =
  | 'LLM_NOT_CONFIGURED'
  | 'LLM_TIMEOUT'
  | 'LLM_HTTP_ERROR'
  | 'LLM_NETWORK_ERROR'
  | 'LLM_INVALID_RESPONSE'

export class LlmError extends Error {
  code: LlmErrorCode
  status?: number

  constructor(code: LlmErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'LlmError'
    this.code = code
    this.status = status
  }
}

export interface LlmContentPart {
  type: 'text'
  text: string
}

export interface LlmImagePart {
  type: 'image_url'
  image_url: { url: string }
}

export type LlmMessageContent = string | (LlmContentPart | LlmImagePart)[]

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant'
  content: LlmMessageContent
}

export interface LlmOptions {
  config?: LlmConfig | null
  fetchImpl?: typeof fetch
  retryDelayMs?: number
}

export const DEFAULT_LLM_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai'
export const DEFAULT_LLM_MODEL = 'gemini-3.5-flash-lite'
export const DEFAULT_LLM_TIMEOUT_MS = 20_000

export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  const apiKey = (env.LLM_API_KEY ?? '').trim()
  if (!apiKey) return null
  return {
    apiKey,
    baseUrl: (env.LLM_BASE_URL ?? '').trim() || DEFAULT_LLM_BASE_URL,
    model: (env.LLM_MODEL ?? '').trim() || DEFAULT_LLM_MODEL,
    timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
  }
}

export const SYSTEM_PROMPT = `You extract recipe ingredients from text or images into strict JSON.
Never judge whether a recipe is safe, healthy, or suitable for anyone.
Return ONLY JSON matching this schema:
{"dish_name": string, "servings": number, "ingredients": [{"raw": string, "name": string, "qty": number|null, "unit": "g"|"kg"|"ml"|"l"|"cup"|"tbsp"|"tsp"|"piece"|"clove"|"slice"|"can"|"pinch"|"splash"|"to_taste"|"unknown", "confidence": number}], "uncertainties": string[]}
Rules:
- name = simple ingredient name in English ("milk", "butter", "soy sauce"), not the whole line.
- qty = numeric quantity converted to the given unit; use null if vague ("a splash", "to taste") and add an uncertainty.
- If a unit is not in the schema, convert accurately to grams or millilitres (1 lb = 453.6 g, 1 oz = 28.35 g, 1 fl oz = 29.57 ml) and note it in uncertainties.
- servings = stated yield; if not stated use 1 and add an uncertainty.
- confidence: 0.95 exact text; 0.7-0.9 inferred unit/name; 0.4-0.6 vague quantity or ambiguous ingredient.
- List every guess or vague phrase in uncertainties.
- Do not invent ingredients that are not in the text. If text is not a recipe, return dish_name "" and empty ingredients.`

const UNIT_ALIASES: Record<string, Unit> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  gm: 'g',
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
  cup: 'cup',
  cups: 'cup',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tbs: 'tbsp',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  piece: 'piece',
  pieces: 'piece',
  pcs: 'piece',
  pc: 'piece',
  clove: 'clove',
  cloves: 'clove',
  slice: 'slice',
  slices: 'slice',
  can: 'can',
  cans: 'can',
  pinch: 'pinch',
  pinches: 'pinch',
  splash: 'splash',
  to_taste: 'to_taste',
  to_taste_: 'to_taste',
  taste: 'to_taste',
  unknown: 'unknown',
}

export function normalizeUnit(raw: unknown): Unit {
  if (typeof raw !== 'string') return 'unknown'
  const trimmed = raw.trim()
  if (trimmed === 'T') return 'tbsp'
  if (trimmed === 't') return 'tsp'
  const key = trimmed.toLowerCase().replace(/[.\s-]+/g, '_')
  if ((UNITS as readonly string[]).includes(key)) return key as Unit
  const alias = UNIT_ALIASES[key] ?? UNIT_ALIASES[key.replace(/_+$/, '')]
  return alias ?? 'unknown'
}

export function parseLooseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(/,/g, '')
  if (!text) return null
  const mixed = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/)
  if (mixed) {
    const denom = Number(mixed[3])
    return denom ? Number(mixed[1]) + Number(mixed[2]) / denom : null
  }
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)$/)
  if (fraction) {
    const denom = Number(fraction[2])
    return denom ? Number(fraction[1]) / denom : null
  }
  const range = text.match(/^(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)$/)
  if (range) return (Number(range[1]) + Number(range[2])) / 2
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

function parseServingsLoose(raw: unknown): number {
  const parsed = parseLooseNumber(raw)
  if (parsed === null || parsed < 1) return 1
  return Math.round(parsed * 100) / 100
}

function clampConfidence(raw: unknown): number {
  const parsed = parseLooseNumber(raw)
  if (parsed === null) return 0.6
  return Math.max(0, Math.min(1, parsed))
}

const ingredientSchema = z.object({
  raw: z.string().optional().default(''),
  name: z.string(),
  qty: z.preprocess(parseLooseNumber, z.number().nullable()),
  unit: z.preprocess(normalizeUnit, z.enum(UNITS)),
  confidence: z.preprocess(clampConfidence, z.number()),
})

const recipeSchema = z.object({
  dish_name: z.string().optional().default(''),
  servings: z.preprocess(parseServingsLoose, z.number().min(1)),
  ingredients: z.array(ingredientSchema),
  uncertainties: z.array(z.string()).optional().default([]),
})

export function validateRecipeJson(data: unknown): ExtractedRecipe {
  const parsed = recipeSchema.safeParse(data)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 4)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ')
    throw new LlmError('LLM_INVALID_RESPONSE', `Recipe JSON did not match schema: ${detail}`)
  }
  const ingredients: ExtractedIngredient[] = parsed.data.ingredients
    .map((item) => ({
      raw: (item.raw || item.name).trim(),
      name: item.name.trim(),
      qty: item.qty,
      unit: item.unit,
      confidence: item.confidence,
    }))
    .filter((item) => item.name.length > 0)
  if (ingredients.length === 0) {
    throw new LlmError('LLM_INVALID_RESPONSE', 'Recipe JSON did not include any usable ingredients')
  }
  return {
    dish_name: parsed.data.dish_name.trim(),
    servings: parsed.data.servings,
    ingredients,
    uncertainties: parsed.data.uncertainties.map((line) => line.trim()).filter(Boolean),
  }
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim()
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fence ? fence[1].trim() : trimmed
}

export function parseRecipeContent(content: string): ExtractedRecipe {
  let data: unknown
  try {
    data = JSON.parse(stripCodeFence(content))
  } catch {
    throw new LlmError('LLM_INVALID_RESPONSE', 'LLM returned invalid JSON')
  }
  return validateRecipeJson(data)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && 'text' in part) {
          const text = (part as { text?: unknown }).text
          return typeof text === 'string' ? text : ''
        }
        return ''
      })
      .join('')
  }
  return ''
}

export async function chatCompletion(
  messages: LlmMessage[],
  options: LlmOptions = {},
): Promise<string> {
  const config = options.config === undefined ? llmConfigFromEnv() : options.config
  if (!config) throw new LlmError('LLM_NOT_CONFIGURED', 'LLM is not configured')
  const fetchImpl = options.fetchImpl ?? fetch
  const retryDelayMs = options.retryDelayMs ?? 500
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`

  let lastError: LlmError | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), config.timeoutMs)
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: controller.signal,
      })
      if (!response.ok) {
        const status = response.status
        if (status === 429 || status >= 500) {
          lastError = new LlmError(
            'LLM_HTTP_ERROR',
            `LLM provider returned HTTP ${status}`,
            status,
          )
          if (attempt === 0) {
            await sleep(retryDelayMs)
            continue
          }
        }
        throw new LlmError('LLM_HTTP_ERROR', `LLM provider returned HTTP ${status}`, status)
      }
      const data = (await response.json()) as {
        choices?: { message?: { content?: unknown } }[]
      }
      const text = contentToText(data?.choices?.[0]?.message?.content)
      if (!text.trim()) throw new LlmError('LLM_INVALID_RESPONSE', 'LLM returned an empty response')
      return text
    } catch (error) {
      if (error instanceof LlmError) {
        if (error.code === 'LLM_HTTP_ERROR' && error.status !== undefined && (error.status === 429 || error.status >= 500)) {
          lastError = error
          if (attempt === 0) {
            await sleep(retryDelayMs)
            continue
          }
        }
        throw error
      }
      const aborted = error instanceof Error && error.name === 'AbortError'
      lastError = aborted
        ? new LlmError('LLM_TIMEOUT', 'LLM request timed out')
        : new LlmError('LLM_NETWORK_ERROR', 'LLM request failed')
      if (attempt === 0) {
        await sleep(retryDelayMs)
        continue
      }
      throw lastError
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError ?? new LlmError('LLM_NETWORK_ERROR', 'LLM request failed')
}

async function requestRecipe(
  messages: LlmMessage[],
  options: LlmOptions,
): Promise<ExtractedRecipe> {
  const first = await chatCompletion(messages, options)
  try {
    return parseRecipeContent(first)
  } catch (error) {
    if (!(error instanceof LlmError) || error.code !== 'LLM_INVALID_RESPONSE') throw error
    const repairMessages: LlmMessage[] = [
      ...messages,
      { role: 'assistant', content: first },
      {
        role: 'user',
        content: `Your JSON did not match the required schema (${error.message}). Return ONLY corrected JSON matching the schema.`,
      },
    ]
    const second = await chatCompletion(repairMessages, options)
    return parseRecipeContent(second)
  }
}

function fewShotMessages(): LlmMessage[] {
  return [
    {
      role: 'user',
      content:
        'Extract the recipe from this text:\n\nIngredients:\n2 tbsp butter\n1 cup whole milk\n1/2 tsp salt\n2 cloves garlic',
    },
    {
      role: 'assistant',
      content: JSON.stringify({
        dish_name: '',
        servings: 1,
        ingredients: [
          { raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.95 },
          { raw: '1 cup whole milk', name: 'whole milk', qty: 1, unit: 'cup', confidence: 0.95 },
          { raw: '1/2 tsp salt', name: 'salt', qty: 0.5, unit: 'tsp', confidence: 0.95 },
          { raw: '2 cloves garlic', name: 'garlic', qty: 2, unit: 'clove', confidence: 0.95 },
        ],
        uncertainties: ['Servings not stated — defaulted to 1; please verify.'],
      }),
    },
    {
      role: 'user',
      content: 'List a typical home recipe for: Pancakes',
    },
    {
      role: 'assistant',
      content: JSON.stringify({
        dish_name: 'Pancakes',
        servings: 4,
        ingredients: [
          { raw: '1 cup all-purpose flour', name: 'all-purpose flour', qty: 1, unit: 'cup', confidence: 0.7 },
          { raw: '1 cup milk', name: 'milk', qty: 1, unit: 'cup', confidence: 0.7 },
          { raw: '1 egg', name: 'egg', qty: 1, unit: 'piece', confidence: 0.7 },
          { raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.7 },
        ],
        uncertainties: ['Typical recipe generated from dish name — verify quantities and brands.'],
      }),
    },
  ]
}

export async function extractRecipeFromText(
  text: string,
  options: LlmOptions = {},
): Promise<ExtractedRecipe> {
  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...fewShotMessages(),
    { role: 'user', content: `Extract the recipe from this text:\n\n${text}` },
  ]
  return requestRecipe(messages, options)
}

export const TYPICAL_RECIPE_UNCERTAINTY =
  'Typical recipe generated from dish name — verify quantities and brands.'
export const TYPICAL_RECIPE_CONFIDENCE_CAP = 0.75

export async function extractTypicalRecipe(
  dishName: string,
  options: LlmOptions = {},
): Promise<ExtractedRecipe> {
  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...fewShotMessages(),
    {
      role: 'user',
      content: `List a typical home recipe for: ${dishName}\nInclude realistic quantities and servings. Mark confidence 0.65-0.7 for typical amounts.`,
    },
  ]
  const recipe = await requestRecipe(messages, options)
  const capped = recipe.ingredients.map((item) => ({
    ...item,
    confidence: Math.min(item.confidence, TYPICAL_RECIPE_CONFIDENCE_CAP),
  }))
  const uncertainties = recipe.uncertainties.includes(TYPICAL_RECIPE_UNCERTAINTY)
    ? recipe.uncertainties
    : [TYPICAL_RECIPE_UNCERTAINTY, ...recipe.uncertainties]
  return {
    dish_name: recipe.dish_name || dishName.trim(),
    servings: recipe.servings,
    ingredients: capped,
    uncertainties,
    estimated: true,
  }
}

export async function extractRecipeFromImage(
  imageBase64: string,
  imageMime: string,
  options: LlmOptions = {},
): Promise<ExtractedRecipe> {
  const messages: LlmMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...fewShotMessages(),
    {
      role: 'user',
      content: [
        { type: 'text', text: 'Extract the recipe from this image.' },
        { type: 'image_url', image_url: { url: `data:${imageMime};base64,${imageBase64}` } },
      ],
    },
  ]
  return requestRecipe(messages, options)
}
