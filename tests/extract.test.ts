import { describe, expect, it, vi } from 'vitest'
import type {
  ExtractLabelResponse,
  ExtractSuccess,
  ExtractedRecipe,
} from '../shared/api'
import { isLabelResponse } from '../src/lib/api'
import { JsonCache } from '../server/services/cache'
import {
  ExtractError,
  confidenceAverage,
  extractRecipe,
  hashExtractRequest,
  prepareTextForParser,
  type ExtractDeps,
} from '../server/services/extract'
import type { LlmConfig } from '../server/services/llm'
import { YtdlpError } from '../server/services/ytdlp'

const LLM_CONFIG: LlmConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://llm.example.test/v1',
  model: 'test-model',
  timeoutMs: 2000,
}

const PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]).toString('base64')

function baseDeps(overrides: ExtractDeps = {}): ExtractDeps {
  return {
    cache: new JsonCache({ filePath: null }),
    llmConfig: null,
    llmRetryDelayMs: 0,
    ...overrides,
  }
}

function llmRecipe(overrides: Partial<ExtractedRecipe> = {}): ExtractedRecipe {
  return {
    dish_name: 'LLM Dish',
    servings: 2,
    ingredients: [
      { raw: '1 cup milk', name: 'milk', qty: 1, unit: 'cup', confidence: 0.95 },
      { raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.9 },
    ],
    uncertainties: ['llm note'],
    ...overrides,
  }
}

async function expectExtractError(promise: Promise<unknown>): Promise<ExtractError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ExtractError)
    return error as ExtractError
  }
  throw new Error('Expected extractRecipe to reject')
}

describe('extract helpers', () => {
  it('hashes requests deterministically per type', () => {
    expect(hashExtractRequest({ type: 'url', url: ' https://youtu.be/a ' })).toBe(
      hashExtractRequest({ type: 'url', url: 'https://youtu.be/a' }),
    )
    expect(hashExtractRequest({ type: 'dish', dishName: 'Chicken  Tikka' })).toBe(
      hashExtractRequest({ type: 'dish', dishName: 'chicken tikka' }),
    )
    expect(hashExtractRequest({ type: 'text', text: 'a' })).not.toBe(
      hashExtractRequest({ type: 'text', text: 'b' }),
    )
    const imageA = hashExtractRequest({ type: 'image', imageBase64: `data:image/png;base64,${PNG_BASE64}` })
    const imageB = hashExtractRequest({ type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' })
    expect(imageA).toBe(imageB)
  })

  it('computes average confidence rounded to two decimals', () => {
    expect(confidenceAverage([])).toBe(0)
    expect(
      confidenceAverage([
        { raw: 'a', name: 'a', qty: null, unit: 'g', confidence: 0.9 },
        { raw: 'b', name: 'b', qty: null, unit: 'g', confidence: 0.6 },
      ]),
    ).toBe(0.75)
  })

  it('prepares title, servings, and prep-time lines for the parser', () => {
    const prepared = prepareTextForParser(
      'Chicken Tikka Masala\nServes 4\nPrep time: 20 minutes\n2 tbsp butter\n1 cup milk',
    )
    expect(prepared).toEqual({
      text: '2 tbsp butter\n1 cup milk',
      dishName: 'Chicken Tikka Masala',
      servingsHint: 4,
    })
  })
})

describe('text extraction', () => {
  it('uses the deterministic parser when no LLM is configured', async () => {
    const result = (await extractRecipe(
      {
        type: 'text',
        text: 'Chicken Tikka Masala\nServes 4\n2 tbsp butter\n1 cup milk\n1 tsp salt',
      },
      baseDeps(),
    )) as ExtractSuccess
    expect(result.meta.source).toBe('text')
    expect(result.meta.extractedBy).toBe('parser')
    expect(result.recipe.dish_name).toBe('Chicken Tikka Masala')
    expect(result.recipe.servings).toBe(4)
    expect(result.recipe.ingredients).toHaveLength(3)
    expect(result.meta.confidenceAvg).toBe(0.9)
    expect(result.meta.warnings).toEqual([])
  })

  it('asks the LLM for ambiguous text and merges uncertainties', async () => {
    const extractTextFn = vi.fn(async () => llmRecipe({ uncertainties: ['llm guess'] }))
    const result = (await extractRecipe(
      { type: 'text', text: 'a splash of milk\na handful of spinach' },
      baseDeps({ llmConfig: LLM_CONFIG, extractTextFn }),
    )) as ExtractSuccess
    expect(extractTextFn).toHaveBeenCalledTimes(1)
    expect(result.meta.extractedBy).toBe('llm')
    expect(result.recipe.dish_name).toBe('LLM Dish')
    expect(result.recipe.uncertainties).toContain('llm guess')
    expect(result.recipe.uncertainties.some((line) => line.includes('a splash of milk'))).toBe(true)
    expect(result.meta.warnings).toEqual([])
  })

  it('does not call the LLM when the parser is confident', async () => {
    const extractTextFn = vi.fn(async () => llmRecipe())
    const result = (await extractRecipe(
      { type: 'text', text: '2 tbsp butter\n1 cup milk\n1 tsp salt' },
      baseDeps({ llmConfig: LLM_CONFIG, extractTextFn }),
    )) as ExtractSuccess
    expect(extractTextFn).not.toHaveBeenCalled()
    expect(result.meta.extractedBy).toBe('parser')
  })

  it('falls back to the parser when the LLM fails on ambiguous text', async () => {
    const extractTextFn = vi.fn(async () => {
      throw new Error('llm down')
    })
    const result = (await extractRecipe(
      { type: 'text', text: 'a splash of milk\na handful of spinach' },
      baseDeps({ llmConfig: LLM_CONFIG, extractTextFn }),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('parser')
    expect(result.recipe.ingredients.length).toBeGreaterThan(0)
    expect(result.meta.warnings[0]).toContain('Automatic extraction was unavailable')
  })

  it('rejects empty and oversized text', async () => {
    const empty = await expectExtractError(
      extractRecipe({ type: 'text', text: '   ' }, baseDeps()),
    )
    expect(empty.code).toBe('INVALID_INPUT')
    expect(empty.status).toBe(400)

    const huge = await expectExtractError(
      extractRecipe({ type: 'text', text: 'a'.repeat(50_001) }, baseDeps()),
    )
    expect(huge.code).toBe('INVALID_INPUT')
    expect(huge.status).toBe(400)
  })

  it('returns EXTRACTION_FAILED with partialText when nothing can be parsed', async () => {
    const error = await expectExtractError(
      extractRecipe({ type: 'text', text: 'Ingredients' }, baseDeps()),
    )
    expect(error.code).toBe('EXTRACTION_FAILED')
    expect(error.status).toBe(422)
    expect(error.fallback).toBe('paste')
    expect(error.partialText).toBe('Ingredients')
  })

  it('returns the same cached result on repeat requests', async () => {
    const deps = baseDeps()
    const request = { type: 'text' as const, text: '2 tbsp butter\n1 cup milk' }
    const first = (await extractRecipe(request, deps)) as ExtractSuccess
    expect(first.meta.cached).toBeUndefined()
    const second = (await extractRecipe(request, deps)) as ExtractSuccess
    expect(second.meta.cached).toBe(true)
    expect(second.recipe.dish_name).toBe(first.recipe.dish_name)
  })
})

describe('dish extraction', () => {
  it('caps confidence, marks the recipe estimated, and adds the typical-recipe uncertainty', async () => {
    const extractDishFn = vi.fn(async () =>
      llmRecipe({
        dish_name: 'Butter Chicken',
        uncertainties: ['extra note'],
      }),
    )
    const result = (await extractRecipe(
      { type: 'dish', dishName: 'Butter Chicken' },
      baseDeps({ llmConfig: LLM_CONFIG, extractDishFn }),
    )) as ExtractSuccess
    expect(extractDishFn).toHaveBeenCalledWith('Butter Chicken', expect.anything())
    expect(result.meta.extractedBy).toBe('llm')
    expect(result.recipe.estimated).toBe(true)
    expect(result.recipe.dish_name).toBe('Butter Chicken')
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.75)).toBe(true)
    expect(result.recipe.uncertainties).toContain(
      'Typical recipe generated from dish name — verify quantities and brands.',
    )
    expect(result.recipe.uncertainties).toContain('extra note')
    expect(result.meta.warnings[0]).toContain('Typical recipe generated from dish name')
    expect(result.meta.confidenceAvg).toBe(0.75)
  })

  it('falls back to a cached demo recipe when the LLM fails', async () => {
    const extractDishFn = vi.fn(async () => {
      throw new Error('llm down')
    })
    const result = (await extractRecipe(
      { type: 'dish', dishName: 'Chicken Tikka Masala' },
      baseDeps({ llmConfig: LLM_CONFIG, extractDishFn }),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('demo-cache')
    expect(result.recipe.dish_name).toBe('Chicken Tikka Masala')
    expect(result.recipe.ingredients.length).toBeGreaterThan(2)
    expect(result.recipe.estimated).toBeFalsy()
    expect(result.recipe.uncertainties[0]).toContain('cached demo recipe')
    expect(result.meta.warnings[0]).toContain('cached demo recipe')
  })

  it('uses the demo recipe without an LLM key when the name matches', async () => {
    const result = (await extractRecipe(
      { type: 'dish', dishName: 'peanut sesame noodles' },
      baseDeps(),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('demo-cache')
    expect(result.recipe.ingredients.length).toBeGreaterThan(2)
  })

  it('returns EXTRACTION_FAILED when neither LLM nor demo matches', async () => {
    const error = await expectExtractError(
      extractRecipe({ type: 'dish', dishName: 'Mystery Dish' }, baseDeps()),
    )
    expect(error.code).toBe('EXTRACTION_FAILED')
    expect(error.status).toBe(422)
    expect(error.fallback).toBe('paste')
  })

  it('rejects empty and oversized dish names', async () => {
    const empty = await expectExtractError(
      extractRecipe({ type: 'dish', dishName: ' ' }, baseDeps()),
    )
    expect(empty.code).toBe('INVALID_INPUT')
    const huge = await expectExtractError(
      extractRecipe({ type: 'dish', dishName: 'x'.repeat(201) }, baseDeps()),
    )
    expect(huge.code).toBe('INVALID_INPUT')
  })
})

describe('url extraction', () => {
  const video = {
    title: 'My Recipe Video',
    description: '2 tbsp butter\n1 cup milk',
    transcript: 'Today we make a quick recipe',
    platform: 'youtube' as const,
  }

  it('extracts from video text with the LLM and passes platform/title metadata', async () => {
    const extractTextFn = vi.fn(async () => llmRecipe())
    const getVideoTextFn = vi.fn(async () => video)
    const result = (await extractRecipe(
      { type: 'url', url: 'https://www.youtube.com/watch?v=abc' },
      baseDeps({ llmConfig: LLM_CONFIG, extractTextFn, getVideoTextFn }),
    )) as ExtractSuccess
    expect(getVideoTextFn).toHaveBeenCalledWith('https://www.youtube.com/watch?v=abc')
    expect(extractTextFn).toHaveBeenCalledTimes(1)
    const prompt = (extractTextFn.mock.calls[0] as unknown as [string])[0]
    expect(prompt).toContain('Title: My Recipe Video')
    expect(prompt).toContain('Transcript:\nToday we make a quick recipe')
    expect(result.meta.extractedBy).toBe('llm')
    expect(result.meta.platform).toBe('youtube')
    expect(result.meta.title).toBe('My Recipe Video')
    expect(result.meta.warnings).toEqual([])
  })

  it('warns when no transcript was available', async () => {
    const getVideoTextFn = vi.fn(async () => ({ ...video, transcript: '' }))
    const result = (await extractRecipe(
      { type: 'url', url: 'https://youtu.be/abc' },
      baseDeps({
        llmConfig: LLM_CONFIG,
        getVideoTextFn,
        extractTextFn: vi.fn(async () => llmRecipe()),
      }),
    )) as ExtractSuccess
    expect(result.meta.warnings).toContain(
      'Used the video title and description (no transcript was available).',
    )
  })

  it('caches repeat URL extractions', async () => {
    const getVideoTextFn = vi.fn(async () => video)
    const deps = baseDeps({
      llmConfig: LLM_CONFIG,
      getVideoTextFn,
      extractTextFn: vi.fn(async () => llmRecipe()),
    })
    const request = { type: 'url' as const, url: 'https://youtu.be/cache-me' }
    await extractRecipe(request, deps)
    const second = (await extractRecipe(request, deps)) as ExtractSuccess
    expect(second.meta.cached).toBe(true)
    expect(getVideoTextFn).toHaveBeenCalledTimes(1)
  })

  it('falls back to parsing description/transcript lines when the LLM fails', async () => {
    const getVideoTextFn = vi.fn(async () => video)
    const result = (await extractRecipe(
      { type: 'url', url: 'https://youtu.be/abc' },
      baseDeps({
        llmConfig: LLM_CONFIG,
        getVideoTextFn,
        extractTextFn: vi.fn(async () => {
          throw new Error('llm down')
        }),
      }),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('parser')
    expect(result.recipe.dish_name).toBe('My Recipe Video')
    expect(result.recipe.ingredients.map((item) => item.name)).toEqual(['butter', 'milk'])
    expect(result.meta.warnings.some((line) => line.includes('Automatic extraction was unavailable'))).toBe(true)
  })

  it('rejects unsupported hosts and empty urls without running yt-dlp', async () => {
    const getVideoTextFn = vi.fn(async () => video)
    const badHost = await expectExtractError(
      extractRecipe(
        { type: 'url', url: 'https://example.com/recipe' },
        baseDeps({ getVideoTextFn }),
      ),
    )
    expect(badHost.code).toBe('INVALID_URL')
    expect(badHost.status).toBe(400)
    expect(badHost.fallback).toBe('paste')
    expect(badHost.message).toContain('Only YouTube and TikTok links are supported')

    const empty = await expectExtractError(
      extractRecipe({ type: 'url', url: '  ' }, baseDeps({ getVideoTextFn })),
    )
    expect(empty.code).toBe('INVALID_INPUT')
    expect(empty.status).toBe(400)

    const long = await expectExtractError(
      extractRecipe(
        { type: 'url', url: `https://youtu.be/${'a'.repeat(2050)}` },
        baseDeps({ getVideoTextFn }),
      ),
    )
    expect(long.code).toBe('INVALID_URL')
    expect(getVideoTextFn).not.toHaveBeenCalled()
  })

  it('maps yt-dlp failures to structured fallback errors', async () => {
    const timeout = await expectExtractError(
      extractRecipe(
        { type: 'url', url: 'https://youtu.be/abc' },
        baseDeps({
          getVideoTextFn: async () => {
            throw new YtdlpError('YTDLP_TIMEOUT', 'timed out')
          },
        }),
      ),
    )
    expect(timeout.code).toBe('URL_FETCH_FAILED')
    expect(timeout.status).toBe(422)
    expect(timeout.fallback).toBe('paste')
    expect(timeout.message).toContain('took too long')

    const failed = await expectExtractError(
      extractRecipe(
        { type: 'url', url: 'https://youtu.be/abc' },
        baseDeps({
          getVideoTextFn: async () => {
            throw new YtdlpError('YTDLP_FAILED', 'boom')
          },
        }),
      ),
    )
    expect(failed.code).toBe('URL_FETCH_FAILED')
    expect(failed.status).toBe(422)
    expect(failed.message).toContain("Couldn't read that link automatically")
  })

  it('returns EXTRACTION_FAILED with partialText when the video text has no recipe', async () => {
    const error = await expectExtractError(
      extractRecipe(
        { type: 'url', url: 'https://youtu.be/abc' },
        baseDeps({
          getVideoTextFn: async () => ({
            title: 'Just chatting',
            description: '',
            transcript: '',
            platform: 'youtube',
          }),
        }),
      ),
    )
    expect(error.code).toBe('EXTRACTION_FAILED')
    expect(error.status).toBe(422)
    expect(error.partialText).toContain('Just chatting')
  })
})

describe('image extraction', () => {
  it('runs OCR then the LLM and caps confidence at the OCR ceiling', async () => {
    const recognizeImageFn = vi.fn(async () => ({
      text: '2 tbsp butter\n1 cup milk',
      confidence: 92,
    }))
    const extractTextFn = vi.fn(async () => llmRecipe())
    const result = (await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({ llmConfig: LLM_CONFIG, recognizeImageFn, extractTextFn }),
    )) as ExtractSuccess
    expect(isLabelResponse(result)).toBe(false)
    expect(recognizeImageFn).toHaveBeenCalledTimes(1)
    const buffer = (recognizeImageFn.mock.calls[0] as unknown as [Buffer])[0]
    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect(buffer[0]).toBe(0x89)
    expect(extractTextFn).toHaveBeenCalledTimes(1)
    expect(result.meta.extractedBy).toBe('ocr+llm')
    expect(result.meta.ocrConfidence).toBe(92)
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.85)).toBe(true)
    expect(result.meta.warnings).toEqual([])
  })

  it('accepts data URLs without a separate mime field', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '2 tbsp butter\n1 cup milk', confidence: 90 }))
    const result = (await extractRecipe(
      { type: 'image', imageBase64: `data:image/png;base64,${PNG_BASE64}` },
      baseDeps({ llmConfig: null, recognizeImageFn }),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('ocr+parser')
    expect(result.recipe.ingredients).toHaveLength(2)
  })

  it('detects nutrition-label text and returns a label response', async () => {
    const recognizeImageFn = vi.fn(async () => ({
      text: 'Nutrition Facts\nServing size 2 tbsp\nCalories 190',
      confidence: 90,
    }))
    const result = await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({ llmConfig: LLM_CONFIG, recognizeImageFn }),
    )
    expect(isLabelResponse(result)).toBe(true)
    const label = result as ExtractLabelResponse
    expect(label.labelText).toContain('Nutrition Facts')
    expect(label.suggested).toBe('barcode')
    expect(label.meta.extractedBy).toBe('ocr')
    expect(label.meta.warnings[0]).toContain('looks like a nutrition label')
  })

  it('uses vision when OCR confidence is low and the text LLM fails', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '2 tbsp buter\n1 cup milk', confidence: 40 }))
    const extractTextFn = vi.fn(async () => {
      throw new Error('text llm down')
    })
    const extractImageFn = vi.fn(async () => llmRecipe())
    const result = (await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({ llmConfig: LLM_CONFIG, recognizeImageFn, extractTextFn, extractImageFn }),
    )) as ExtractSuccess
    expect(extractImageFn).toHaveBeenCalledWith(PNG_BASE64, 'image/png', expect.anything())
    expect(result.meta.extractedBy).toBe('ocr+llm')
    expect(result.meta.ocrConfidence).toBe(40)
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.85)).toBe(true)
    expect(result.meta.warnings).toContain(
      'Read the image with vision because OCR confidence was low.',
    )
  })

  it('uses vision when OCR fails entirely', async () => {
    const recognizeImageFn = vi.fn(async () => {
      throw new Error('tesseract failed')
    })
    const extractImageFn = vi.fn(async () => llmRecipe())
    const result = (await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({ llmConfig: LLM_CONFIG, recognizeImageFn, extractImageFn }),
    )) as ExtractSuccess
    expect(extractImageFn).toHaveBeenCalledTimes(1)
    expect(result.meta.extractedBy).toBe('ocr+llm')
    expect(result.meta.ocrConfidence).toBe(0)
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.85)).toBe(true)
  })

  it('falls back to the parser with a low-confidence warning when OCR is weak', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '2 tbsp butter\n1 cup milk', confidence: 50 }))
    const result = (await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({ llmConfig: null, recognizeImageFn }),
    )) as ExtractSuccess
    expect(result.meta.extractedBy).toBe('ocr+parser')
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.5)).toBe(true)
    expect(result.meta.warnings).toContain('OCR confidence was low — verify every ingredient.')
  })

  it('falls back to the parser when the LLM fails on good OCR text', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '2 tbsp butter\n1 cup milk', confidence: 70 }))
    const extractImageFn = vi.fn(async () => llmRecipe())
    const result = (await extractRecipe(
      { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
      baseDeps({
        llmConfig: LLM_CONFIG,
        recognizeImageFn,
        extractTextFn: vi.fn(async () => {
          throw new Error('llm down')
        }),
        extractImageFn,
      }),
    )) as ExtractSuccess
    expect(extractImageFn).not.toHaveBeenCalled()
    expect(result.meta.extractedBy).toBe('ocr+parser')
    expect(result.recipe.ingredients.every((item) => item.confidence <= 0.7)).toBe(true)
  })

  it('returns OCR_FAILED when the image cannot be read and no LLM is configured', async () => {
    const error = await expectExtractError(
      extractRecipe(
        { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
        baseDeps({
          recognizeImageFn: async () => {
            throw new Error('tesseract failed')
          },
        }),
      ),
    )
    expect(error.code).toBe('OCR_FAILED')
    expect(error.status).toBe(422)
    expect(error.fallback).toBe('paste')
  })

  it('returns EXTRACTION_FAILED with partialText when OCR text has no recipe lines', async () => {
    const error = await expectExtractError(
      extractRecipe(
        { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/png' },
        baseDeps({
          llmConfig: LLM_CONFIG,
          recognizeImageFn: async () => ({ text: 'Ingredients', confidence: 90 }),
          extractTextFn: async () => {
            throw new Error('llm down')
          },
        }),
      ),
    )
    expect(error.code).toBe('EXTRACTION_FAILED')
    expect(error.status).toBe(422)
    expect(error.partialText).toBe('Ingredients')
  })

  it('validates the image payload before OCR', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '', confidence: 0 }))

    const empty = await expectExtractError(
      extractRecipe({ type: 'image', imageBase64: '' }, baseDeps({ recognizeImageFn })),
    )
    expect(empty.code).toBe('INVALID_INPUT')
    expect(empty.status).toBe(400)

    const notImage = await expectExtractError(
      extractRecipe(
        { type: 'image', imageBase64: Buffer.from('hello').toString('base64'), imageMime: 'image/png' },
        baseDeps({ recognizeImageFn }),
      ),
    )
    expect(notImage.code).toBe('IMAGE_UNSUPPORTED')
    expect(notImage.status).toBe(415)

    const gif = await expectExtractError(
      extractRecipe(
        { type: 'image', imageBase64: PNG_BASE64, imageMime: 'image/gif' },
        baseDeps({ recognizeImageFn }),
      ),
    )
    expect(gif.code).toBe('IMAGE_UNSUPPORTED')
    expect(gif.status).toBe(415)

    const tooBig = await expectExtractError(
      extractRecipe(
        {
          type: 'image',
          imageBase64: Buffer.alloc(5 * 1024 * 1024 + 1, 1).toString('base64'),
          imageMime: 'image/png',
        },
        baseDeps({ recognizeImageFn }),
      ),
    )
    expect(tooBig.code).toBe('IMAGE_TOO_LARGE')
    expect(tooBig.status).toBe(413)
    expect(recognizeImageFn).not.toHaveBeenCalled()
  })

  it('caches image extractions by content hash', async () => {
    const recognizeImageFn = vi.fn(async () => ({ text: '2 tbsp butter\n1 cup milk', confidence: 90 }))
    const deps = baseDeps({ recognizeImageFn })
    const request = { type: 'image' as const, imageBase64: PNG_BASE64, imageMime: 'image/png' }
    await extractRecipe(request, deps)
    const second = (await extractRecipe(request, deps)) as ExtractSuccess
    expect(second.meta.cached).toBe(true)
    expect(recognizeImageFn).toHaveBeenCalledTimes(1)
  })
})

describe('extractRecipe fallback for unknown type', () => {
  it('throws INVALID_INPUT for unsupported request types', async () => {
    const error = await expectExtractError(
      extractRecipe({ type: 'bogus' as unknown as 'text' }, baseDeps()),
    )
    expect(error.code).toBe('INVALID_INPUT')
    expect(error.status).toBe(400)
  })
})
