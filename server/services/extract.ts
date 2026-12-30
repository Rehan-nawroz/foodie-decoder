import { createHash } from 'node:crypto'
import type {
  ExtractLabelResponse,
  ExtractMeta,
  ExtractMethod,
  ExtractRequest,
  ExtractSuccess,
  ExtractedIngredient,
  ExtractedRecipe,
} from '../../shared/api'
import type { Recipe, Unit } from '../../shared/types'
import { normalizeName } from '../../shared/catalog'
import { parseRecipeText } from '../../shared/parse'
import { findDemoRecipeByName } from '../../src/lib/demo'
import { CACHE_TTL_MS, cacheKeys, getCache, type JsonCache } from './cache'
import {
  extractRecipeFromImage,
  extractRecipeFromText,
  extractTypicalRecipe,
  llmConfigFromEnv,
  normalizeUnit,
  parseLooseNumber,
  TYPICAL_RECIPE_CONFIDENCE_CAP,
  TYPICAL_RECIPE_UNCERTAINTY,
  type LlmConfig,
  type LlmOptions,
} from './llm'
import {
  OcrError,
  looksLikeLabelText,
  ocrConfidenceCap,
  recognizeImage,
  validateImage,
  type OcrResult,
} from './ocr'
import {
  combineVideoText,
  getVideoText,
  validateVideoUrl,
  YtdlpError,
  type YtdlpResult,
} from './ytdlp'

export type ExtractErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_URL'
  | 'URL_FETCH_FAILED'
  | 'EXTRACTION_FAILED'
  | 'IMAGE_TOO_LARGE'
  | 'IMAGE_UNSUPPORTED'
  | 'OCR_FAILED'

export class ExtractError extends Error {
  code: ExtractErrorCode
  status: number
  fallback: 'paste' | 'manual'
  partialText?: string

  constructor(
    code: ExtractErrorCode,
    message: string,
    status: number,
    fallback: 'paste' | 'manual' = 'paste',
    partialText?: string,
  ) {
    super(message)
    this.name = 'ExtractError'
    this.code = code
    this.status = status
    this.fallback = fallback
    this.partialText = partialText
  }
}

export interface ExtractDeps {
  cache?: JsonCache
  llmConfig?: LlmConfig | null
  llmFetch?: typeof fetch
  llmRetryDelayMs?: number
  getVideoTextFn?: typeof getVideoText
  recognizeImageFn?: typeof recognizeImage
  extractTextFn?: typeof extractRecipeFromText
  extractDishFn?: typeof extractTypicalRecipe
  extractImageFn?: typeof extractRecipeFromImage
  findDemoFn?: (query: string) => Recipe | null
}

export type ExtractResult = ExtractSuccess | ExtractLabelResponse

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function hashExtractRequest(request: ExtractRequest): string {
  if (request.type === 'url') return sha256(`url:${(request.url ?? '').trim()}`)
  if (request.type === 'text') return sha256(`text:${(request.text ?? '').trim()}`)
  if (request.type === 'dish') return sha256(`dish:${normalizeName(request.dishName ?? '')}`)
  const raw = request.imageBase64 ?? ''
  const dataUrl = raw.match(/^data:([^;]+);base64,(.*)$/s)
  const mime = request.imageMime ?? dataUrl?.[1] ?? ''
  const base64 = dataUrl ? dataUrl[2] : raw
  return sha256(`image:${mime}:${sha256(base64)}`)
}

export function confidenceAverage(ingredients: ExtractedIngredient[]): number {
  if (ingredients.length === 0) return 0
  const total = ingredients.reduce((sum, item) => sum + item.confidence, 0)
  return Math.round((total / ingredients.length) * 100) / 100
}

export function toExtractedRecipe(recipe: Recipe): ExtractedRecipe {
  return {
    dish_name: recipe.dishName,
    servings: recipe.servings,
    ingredients: recipe.ingredients.map((item) => ({
      raw: item.raw || item.name,
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      confidence: item.confidence,
      ...(item.note ? { note: item.note } : {}),
    })),
    uncertainties: [...recipe.uncertainties],
    ...(recipe.estimated ? { estimated: true } : {}),
  }
}

function cleanRecipe(recipe: ExtractedRecipe, fallbackDish: string): ExtractedRecipe {
  const ingredients = recipe.ingredients
    .map((item) => ({
      raw: (item.raw || item.name).trim(),
      name: item.name.trim(),
      qty: parseLooseNumber(item.qty),
      unit: normalizeUnit(item.unit) as Unit,
      confidence: Math.max(0, Math.min(1, item.confidence)),
      ...(item.note ? { note: item.note } : {}),
    }))
    .filter((item) => item.name.length > 0)
  return {
    dish_name: (recipe.dish_name || fallbackDish).trim() || fallbackDish,
    servings: Number.isFinite(recipe.servings) && recipe.servings >= 1 ? recipe.servings : 1,
    ingredients,
    uncertainties: recipe.uncertainties.map((line) => line.trim()).filter(Boolean),
    ...(recipe.estimated ? { estimated: true } : {}),
  }
}

function capConfidence(recipe: ExtractedRecipe, cap: number): ExtractedRecipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((item) => ({
      ...item,
      confidence: Math.min(item.confidence, cap),
    })),
  }
}

function mergeUncertainties(primary: string[], secondary: string[]): string[] {
  const out: string[] = []
  for (const line of [...primary, ...secondary]) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (!out.includes(trimmed)) out.push(trimmed)
  }
  return out
}

export interface PreparedParserText {
  text: string
  dishName?: string
  servingsHint?: number
}

export function prepareTextForParser(text: string): PreparedParserText {
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  let dishName: string | undefined
  let servingsHint: number | undefined
  const kept: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const servings = line.match(/^(?:serves?|servings?|yield)\s*[:\-]?\s*(\d+)/i)
    if (servings) {
      const parsed = Number(servings[1])
      if (Number.isFinite(parsed) && parsed >= 1) servingsHint = parsed
      continue
    }
    if (/^(prep|cook|total)\s*time\b/i.test(line)) continue
    if (
      index === 0 &&
      !/\d/.test(line) &&
      line.split(/\s+/).length <= 8 &&
      !/^(ingredients?|for the)\b/i.test(line) &&
      !/^(a|an|some|few|about|approx|half|pinch|dash|splash|handful)\b/i.test(line)
    ) {
      dishName = line
      continue
    }
    kept.push(line)
  }
  return { text: kept.join('\n'), dishName, servingsHint }
}

function parseFallback(
  text: string,
  fallbackDish: string,
): { recipe: ExtractedRecipe; parsedCount: number; ambiguous: boolean } {
  const prepared = prepareTextForParser(text)
  const parsed = parseRecipeText(prepared.text, prepared.dishName ?? fallbackDish)
  if (prepared.servingsHint) {
    parsed.servings = prepared.servingsHint
    parsed.uncertainties = parsed.uncertainties.filter(
      (line) => !/servings not stated/i.test(line),
    )
  }
  const recipe = toExtractedRecipe(parsed)
  const parsedCount = recipe.ingredients.length
  const ambiguous =
    parsedCount === 0 || recipe.ingredients.some((item) => item.confidence < 0.6)
  return { recipe, parsedCount, ambiguous }
}

function parseVideoFallback(video: YtdlpResult, combinedText: string) {
  const title = video.title || 'Video recipe'
  const candidates = [video.description, video.transcript, combinedText].filter(
    (candidate) => candidate.trim().length > 0,
  )
  let best: ReturnType<typeof parseFallback> | null = null
  let bestScore = Number.NEGATIVE_INFINITY
  for (const candidate of candidates) {
    const parsed = parseFallback(candidate, title)
    const confident = parsed.recipe.ingredients.filter((item) => item.confidence >= 0.7).length
    const score = confident * 100 - (parsed.recipe.ingredients.length - confident) * 10
    if (score > bestScore) {
      best = parsed
      bestScore = score
    }
  }
  return best ?? parseFallback(combinedText, title)
}

function buildSuccess(
  request: ExtractRequest,
  recipe: ExtractedRecipe,
  meta: Omit<ExtractMeta, 'source' | 'confidenceAvg'>,
): ExtractSuccess {
  return {
    recipe,
    meta: {
      source: request.type,
      ...meta,
      confidenceAvg: confidenceAverage(recipe.ingredients),
    },
  }
}

function mapYtdlpError(error: unknown): ExtractError {
  if (error instanceof YtdlpError) {
    if (error.code === 'YTDLP_TIMEOUT') {
      return new ExtractError(
        'URL_FETCH_FAILED',
        "Couldn't read that link automatically — it took too long. Paste the recipe text instead.",
        422,
        'paste',
      )
    }
    if (error.code === 'URL_NOT_ALLOWED') {
      return new ExtractError(
        'INVALID_URL',
        'Only YouTube and TikTok links are supported. Paste the recipe text instead.',
        400,
        'paste',
      )
    }
    return new ExtractError(
      'URL_FETCH_FAILED',
      "Couldn't read that link automatically. Paste the recipe text instead.",
      422,
      'paste',
    )
  }
  return new ExtractError(
    'URL_FETCH_FAILED',
    "Couldn't read that link automatically. Paste the recipe text instead.",
    422,
    'paste',
  )
}

async function extractFromUrl(
  request: ExtractRequest,
  deps: ExtractDeps,
  llmOptions: LlmOptions,
  cache: JsonCache,
  cacheKey: string,
): Promise<ExtractSuccess> {
  const rawUrl = (request.url ?? '').trim()
  if (!rawUrl) {
    throw new ExtractError('INVALID_INPUT', 'Paste a YouTube or TikTok link first.', 400, 'paste')
  }
  if (rawUrl.length > 2048) {
    throw new ExtractError('INVALID_URL', 'That link is too long.', 400, 'paste')
  }
  const validated = validateVideoUrl(rawUrl)
  if (!validated) {
    throw new ExtractError(
      'INVALID_URL',
      'Only YouTube and TikTok links are supported. Paste the recipe text instead.',
      400,
      'paste',
    )
  }

  const getVideo = deps.getVideoTextFn ?? getVideoText
  let video: YtdlpResult
  try {
    video = await getVideo(validated.url)
  } catch (error) {
    throw mapYtdlpError(error)
  }

  const text = combineVideoText(video)
  if (!text.trim()) {
    throw new ExtractError(
      'URL_FETCH_FAILED',
      "Couldn't read that link automatically. Paste the recipe text instead.",
      422,
      'paste',
    )
  }

  const warnings: string[] = []
  if (!video.transcript) {
    warnings.push('Used the video title and description (no transcript was available).')
  }
  const extractText = deps.extractTextFn ?? extractRecipeFromText
  if (llmOptions.config) {
    try {
      const llmRecipe = cleanRecipe(
        await extractText(text, llmOptions),
        video.title || 'Video recipe',
      )
      if (llmRecipe.ingredients.length > 0) {
        const result = buildSuccess(request, llmRecipe, {
          extractedBy: 'llm',
          warnings,
          platform: video.platform,
          title: video.title || undefined,
        })
        cache.set(cacheKey, result, CACHE_TTL_MS.extract)
        return result
      }
    } catch {
      warnings.push('Automatic extraction was unavailable — parsed ingredient lines from the video text. Check every row.')
    }
  } else {
    warnings.push('Automatic extraction was unavailable — parsed ingredient lines from the video text. Check every row.')
  }

  const parserText = [video.description, video.transcript].filter(Boolean).join('\n')
  const fallback = parseVideoFallback(video, text)
  if (fallback.parsedCount > 0) {
    const result = buildSuccess(request, fallback.recipe, {
      extractedBy: 'parser',
      warnings,
      platform: video.platform,
      title: video.title || undefined,
    })
    cache.set(cacheKey, result, CACHE_TTL_MS.extract)
    return result
  }

  throw new ExtractError(
    'EXTRACTION_FAILED',
    "Couldn't find a recipe in that link. Paste the recipe text instead.",
    422,
    'paste',
    (parserText || text).slice(0, 8000),
  )
}

async function extractFromText(
  request: ExtractRequest,
  deps: ExtractDeps,
  llmOptions: LlmOptions,
  cache: JsonCache,
  cacheKey: string,
): Promise<ExtractSuccess> {
  const text = (request.text ?? '').trim()
  if (!text) {
    throw new ExtractError('INVALID_INPUT', 'Paste the recipe text first.', 400, 'paste')
  }
  if (text.length > 50_000) {
    throw new ExtractError('INVALID_INPUT', 'That recipe text is too long.', 400, 'paste')
  }

  const parsed = parseFallback(text, 'Pasted recipe')
  const needsLlm = parsed.parsedCount < 2 || parsed.ambiguous
  const extractText = deps.extractTextFn ?? extractRecipeFromText

  if (needsLlm && llmOptions.config) {
    try {
      const llmRecipe = cleanRecipe(await extractText(text, llmOptions), 'Pasted recipe')
      if (llmRecipe.ingredients.length > 0) {
        const parserUncertainties = parsed.recipe.uncertainties.filter(
          (line) =>
            !/servings not stated/i.test(line) ||
            (llmRecipe.servings === 1 && parsed.recipe.servings === 1),
        )
        const merged: ExtractedRecipe = {
          ...llmRecipe,
          uncertainties: mergeUncertainties(llmRecipe.uncertainties, parserUncertainties),
        }
        const result = buildSuccess(request, merged, {
          extractedBy: 'llm',
          warnings: [],
        })
        cache.set(cacheKey, result, CACHE_TTL_MS.extract)
        return result
      }
    } catch {
      // fall through to parser result
    }
  }

  if (parsed.parsedCount > 0) {
    const result = buildSuccess(request, parsed.recipe, {
      extractedBy: 'parser',
      warnings:
        needsLlm && llmOptions.config
          ? ['Automatic extraction was unavailable — parsed ingredient lines instead.']
          : [],
    })
    cache.set(cacheKey, result, CACHE_TTL_MS.extract)
    return result
  }

  throw new ExtractError(
    'EXTRACTION_FAILED',
    "Couldn't find ingredient lines in that text. Try one ingredient per line, or enter them manually.",
    422,
    'paste',
    text.slice(0, 8000),
  )
}

async function extractFromDish(
  request: ExtractRequest,
  deps: ExtractDeps,
  llmOptions: LlmOptions,
  cache: JsonCache,
  cacheKey: string,
): Promise<ExtractSuccess> {
  const dishName = (request.dishName ?? '').trim()
  if (!dishName) {
    throw new ExtractError('INVALID_INPUT', 'Type a dish name first.', 400, 'paste')
  }
  if (dishName.length > 200) {
    throw new ExtractError('INVALID_INPUT', 'That dish name is too long.', 400, 'paste')
  }

  const extractDish = deps.extractDishFn ?? extractTypicalRecipe
  if (llmOptions.config) {
    try {
      const recipe = cleanRecipe(await extractDish(dishName, llmOptions), dishName)
      if (recipe.ingredients.length > 0) {
        const capped = capConfidence(recipe, TYPICAL_RECIPE_CONFIDENCE_CAP)
        const uncertainties = capped.uncertainties.includes(TYPICAL_RECIPE_UNCERTAINTY)
          ? capped.uncertainties
          : [TYPICAL_RECIPE_UNCERTAINTY, ...capped.uncertainties]
        const result = buildSuccess(
          request,
          { ...capped, dish_name: capped.dish_name || dishName, estimated: true, uncertainties },
          {
            extractedBy: 'llm',
            warnings: ['Typical recipe generated from dish name — verify quantities and brands.'],
          },
        )
        cache.set(cacheKey, result, CACHE_TTL_MS.extract)
        return result
      }
    } catch {
      // fall through to demo cache
    }
  }

  const findDemo = deps.findDemoFn ?? findDemoRecipeByName
  const demo = findDemo(dishName)
  if (demo && demo.ingredients.length > 0) {
    const recipe: ExtractedRecipe = {
      ...toExtractedRecipe(demo),
      dish_name: demo.dishName,
      uncertainties: mergeUncertainties(demo.uncertainties, [
        'Matched a cached demo recipe — automatic typical-recipe generation was unavailable.',
      ]),
    }
    const result = buildSuccess(request, recipe, {
      extractedBy: 'demo-cache',
      warnings: [
        'Matched a cached demo recipe — automatic typical-recipe generation was unavailable.',
      ],
    })
    cache.set(cacheKey, result, CACHE_TTL_MS.extract)
    return result
  }

  throw new ExtractError(
    'EXTRACTION_FAILED',
    'No typical recipe available for that dish yet. Paste the recipe text instead.',
    422,
    'paste',
  )
}

function decodeImageRequest(request: ExtractRequest): {
  buffer: Buffer
  mime: string | undefined
  base64: string
} {
  const raw = (request.imageBase64 ?? '').trim()
  if (!raw) {
    throw new ExtractError('INVALID_INPUT', 'Choose an image first.', 400, 'paste')
  }
  const dataUrl = raw.match(/^data:([^;]+);base64,(.*)$/s)
  const base64 = (dataUrl ? dataUrl[2] : raw).replace(/\s+/g, '')
  if (!base64) {
    throw new ExtractError('INVALID_INPUT', 'Choose an image first.', 400, 'paste')
  }
  if (base64.length > 7_500_000) {
    throw new ExtractError('IMAGE_TOO_LARGE', 'Image is larger than 5 MB.', 413, 'paste')
  }
  let buffer: Buffer
  try {
    buffer = Buffer.from(base64, 'base64')
  } catch {
    throw new ExtractError('IMAGE_UNSUPPORTED', 'Unsupported image data.', 415, 'paste')
  }
  const mime = request.imageMime ?? dataUrl?.[1]
  return { buffer, mime, base64 }
}

async function extractFromImage(
  request: ExtractRequest,
  deps: ExtractDeps,
  llmOptions: LlmOptions,
  cache: JsonCache,
  cacheKey: string,
): Promise<ExtractResult> {
  const { buffer, mime, base64 } = decodeImageRequest(request)
  let validatedMime: string
  try {
    validatedMime = validateImage(buffer, mime).mime
  } catch (error) {
    if (error instanceof OcrError) {
      if (error.code === 'IMAGE_TOO_LARGE') {
        throw new ExtractError('IMAGE_TOO_LARGE', 'Image is larger than 5 MB.', 413, 'paste')
      }
      if (error.code === 'INVALID_IMAGE') {
        throw new ExtractError('INVALID_INPUT', 'Image is empty.', 400, 'paste')
      }
      throw new ExtractError(
        'IMAGE_UNSUPPORTED',
        'Unsupported image type — use JPG, PNG, or WebP.',
        415,
        'paste',
      )
    }
    throw error
  }

  const recognize = deps.recognizeImageFn ?? recognizeImage
  let ocr: OcrResult | null = null
  let ocrFailed = false
  try {
    ocr = await recognize(buffer)
  } catch {
    ocrFailed = true
  }
  const ocrText = ocr?.text?.trim() ?? ''
  const ocrConfidence = ocr?.confidence ?? 0

  if (ocrText && looksLikeLabelText(ocrText)) {
    const result: ExtractLabelResponse = {
      labelText: ocrText,
      suggested: 'barcode',
      meta: {
        source: 'image',
        extractedBy: 'ocr',
        confidenceAvg: ocrConfidenceCap(ocrConfidence),
        warnings: [
          'This looks like a nutrition label. Enter the barcode for exact product data, or paste the text as a recipe.',
        ],
        ocrConfidence,
      },
    }
    cache.set(cacheKey, result, CACHE_TTL_MS.extract)
    return result
  }

  const warnings: string[] = []
  const extractText = deps.extractTextFn ?? extractRecipeFromText
  const extractImage = deps.extractImageFn ?? extractRecipeFromImage
  let recipe: ExtractedRecipe | null = null
  let usedVision = false
  let usedLlm = false

  if (llmOptions.config) {
    if (ocrText) {
      try {
        const candidate = cleanRecipe(await extractText(ocrText, llmOptions), 'Recipe from image')
        if (candidate.ingredients.length > 0) {
          recipe = candidate
          usedLlm = true
        }
      } catch {
        // try vision fallback below
      }
    }
    if (!recipe && (ocrFailed || ocrText.length === 0 || ocrConfidence < 60)) {
      try {
        const candidate = cleanRecipe(
          await extractImage(base64, validatedMime, llmOptions),
          'Recipe from image',
        )
        if (candidate.ingredients.length > 0) {
          recipe = candidate
          usedVision = true
          usedLlm = true
          warnings.push('Read the image with vision because OCR confidence was low.')
        }
      } catch {
        // fall through to parser/error
      }
    }
  }

  if (!recipe && ocrText) {
    const fallback = parseFallback(ocrText, 'Recipe from image')
    if (fallback.parsedCount > 0) recipe = fallback.recipe
  }

  if (!recipe) {
    if (ocrText) {
      throw new ExtractError(
        'EXTRACTION_FAILED',
        "We couldn't find recipe lines in that image. Paste the recipe text instead.",
        422,
        'paste',
        ocrText,
      )
    }
    throw new ExtractError(
      'OCR_FAILED',
      "We couldn't read the image clearly. Paste the recipe text instead.",
      422,
      'paste',
    )
  }

  const cap = usedVision ? 0.85 : ocrConfidenceCap(ocrConfidence)
  const capped = capConfidence(recipe, cap)
  if (!usedVision && ocrConfidence < 60) {
    warnings.push('OCR confidence was low — verify every ingredient.')
  }
  const method: ExtractMethod = usedLlm ? 'ocr+llm' : 'ocr+parser'
  const result = buildSuccess(request, capped, {
    extractedBy: method,
    warnings,
    ocrConfidence,
  })
  cache.set(cacheKey, result, CACHE_TTL_MS.extract)
  return result
}

export async function extractRecipe(
  request: ExtractRequest,
  deps: ExtractDeps = {},
): Promise<ExtractResult> {
  const cache = deps.cache ?? getCache()
  const cacheKey = cacheKeys.extract(hashExtractRequest(request))
  const cached = cache.get<ExtractResult>(cacheKey)
  if (cached) {
    return {
      ...cached,
      meta: { ...cached.meta, cached: true },
    }
  }

  const config = deps.llmConfig === undefined ? llmConfigFromEnv() : deps.llmConfig
  const llmOptions: LlmOptions = {
    config,
    fetchImpl: deps.llmFetch,
    retryDelayMs: deps.llmRetryDelayMs,
  }

  if (request.type === 'url') {
    return extractFromUrl(request, deps, llmOptions, cache, cacheKey)
  }
  if (request.type === 'text') {
    return extractFromText(request, deps, llmOptions, cache, cacheKey)
  }
  if (request.type === 'dish') {
    return extractFromDish(request, deps, llmOptions, cache, cacheKey)
  }
  if (request.type === 'image') {
    return extractFromImage(request, deps, llmOptions, cache, cacheKey)
  }
  throw new ExtractError('INVALID_INPUT', 'Unsupported extraction type.', 400, 'paste')
}
