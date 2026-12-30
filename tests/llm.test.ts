import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LLM_BASE_URL,
  DEFAULT_LLM_MODEL,
  LlmError,
  SYSTEM_PROMPT,
  TYPICAL_RECIPE_CONFIDENCE_CAP,
  TYPICAL_RECIPE_UNCERTAINTY,
  chatCompletion,
  extractRecipeFromImage,
  extractRecipeFromText,
  extractTypicalRecipe,
  llmConfigFromEnv,
  normalizeUnit,
  parseLooseNumber,
  parseRecipeContent,
  validateRecipeJson,
  type LlmConfig,
  type LlmOptions,
} from '../server/services/llm'

const TEST_CONFIG: LlmConfig = {
  apiKey: 'test-secret-key',
  baseUrl: 'https://llm.example.test/v1',
  model: 'test-model',
  timeoutMs: 2000,
}

function okResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function errorResponse(status: number): Response {
  return new Response(JSON.stringify({ error: { message: 'provider error' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (call: number, url: string, init?: RequestInit) => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    return handler(calls.length, url, init)
  }) as typeof fetch
  return { fetchImpl, calls }
}

const validRecipe = {
  dish_name: 'Test Dish',
  servings: 2,
  ingredients: [
    { raw: '1 cup milk', name: 'milk', qty: 1, unit: 'cup', confidence: 0.95 },
    { raw: '2 tbsp butter', name: 'butter', qty: 2, unit: 'tbsp', confidence: 0.9 },
  ],
  uncertainties: [],
}

describe('llm config', () => {
  it('returns null when no API key is set', () => {
    expect(llmConfigFromEnv({})).toBeNull()
    expect(llmConfigFromEnv({ LLM_API_KEY: '   ' })).toBeNull()
  })

  it('uses env values and sensible defaults', () => {
    expect(llmConfigFromEnv({ LLM_API_KEY: 'k' })).toEqual({
      apiKey: 'k',
      baseUrl: DEFAULT_LLM_BASE_URL,
      model: DEFAULT_LLM_MODEL,
      timeoutMs: 20_000,
    })
    expect(
      llmConfigFromEnv({
        LLM_API_KEY: 'k',
        LLM_BASE_URL: 'https://example.test/openai/',
        LLM_MODEL: 'custom-model',
      }),
    ).toMatchObject({ baseUrl: 'https://example.test/openai/', model: 'custom-model' })
  })
})

describe('LLM response normalization', () => {
  it('normalizes common unit aliases', () => {
    expect(normalizeUnit('T')).toBe('tbsp')
    expect(normalizeUnit('t')).toBe('tsp')
    expect(normalizeUnit('cups')).toBe('cup')
    expect(normalizeUnit('Tablespoons')).toBe('tbsp')
    expect(normalizeUnit('grams')).toBe('g')
    expect(normalizeUnit('to taste')).toBe('to_taste')
    expect(normalizeUnit('to_taste')).toBe('to_taste')
    expect(normalizeUnit('fl oz')).toBe('unknown')
    expect(normalizeUnit(null)).toBe('unknown')
  })

  it('parses loose quantities including fractions and ranges', () => {
    expect(parseLooseNumber(2)).toBe(2)
    expect(parseLooseNumber('2')).toBe(2)
    expect(parseLooseNumber('1/2')).toBe(0.5)
    expect(parseLooseNumber('1 1/2')).toBe(1.5)
    expect(parseLooseNumber('2-3')).toBe(2.5)
    expect(parseLooseNumber('2–3')).toBe(2.5)
    expect(parseLooseNumber('')).toBeNull()
    expect(parseLooseNumber(null)).toBeNull()
    expect(parseLooseNumber('a splash')).toBeNull()
  })

  it('validates and normalizes a recipe JSON payload', () => {
    const recipe = validateRecipeJson({
      dish_name: '  Soup  ',
      servings: '4',
      ingredients: [
        { raw: '1/2 tsp salt', name: ' salt ', qty: '1/2', unit: 'teaspoons', confidence: '0.9' },
        { raw: '', name: '', qty: 1, unit: 'g', confidence: 0.5 },
        { name: 'butter', qty: 'a splash', unit: 'T', confidence: 2 },
      ],
      uncertainties: ['  note  ', ''],
    })
    expect(recipe.dish_name).toBe('Soup')
    expect(recipe.servings).toBe(4)
    expect(recipe.ingredients).toEqual([
      { raw: '1/2 tsp salt', name: 'salt', qty: 0.5, unit: 'tsp', confidence: 0.9 },
      { raw: 'butter', name: 'butter', qty: null, unit: 'tbsp', confidence: 1 },
    ])
    expect(recipe.uncertainties).toEqual(['note'])
  })

  it('defaults servings below 1 to 1 and rejects invalid shapes', () => {
    expect(validateRecipeJson({ ...validRecipe, servings: 0 }).servings).toBe(1)
    expect(() => validateRecipeJson({ dish_name: 'x', servings: 1, ingredients: 'nope' })).toThrow(
      LlmError,
    )
    try {
      validateRecipeJson({ nope: true })
    } catch (error) {
      expect(error).toBeInstanceOf(LlmError)
      expect((error as LlmError).code).toBe('LLM_INVALID_RESPONSE')
    }
  })

  it('parses content wrapped in a JSON code fence', () => {
    const recipe = parseRecipeContent('```json\n' + JSON.stringify(validRecipe) + '\n```')
    expect(recipe.dish_name).toBe('Test Dish')
    expect(recipe.ingredients).toHaveLength(2)
  })
})

describe('chatCompletion', () => {
  it('calls the OpenAI-compatible endpoint with JSON response format and temperature 0', async () => {
    const { fetchImpl, calls } = mockFetch(async () => okResponse('{"ok":true}'))
    const result = await chatCompletion([{ role: 'user', content: 'hi' }], {
      config: TEST_CONFIG,
      fetchImpl,
    })
    expect(result).toBe('{"ok":true}')
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://llm.example.test/v1/chat/completions')
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer test-secret-key')
    const body = JSON.parse(String(calls[0].init?.body)) as {
      model: string
      temperature: number
      response_format: { type: string }
    }
    expect(body.model).toBe('test-model')
    expect(body.temperature).toBe(0)
    expect(body.response_format).toEqual({ type: 'json_object' })
  })

  it('does not retry 4xx errors and never includes the key in error messages', async () => {
    const { fetchImpl, calls } = mockFetch(async () => errorResponse(400))
    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], {
        config: TEST_CONFIG,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ code: 'LLM_HTTP_ERROR', status: 400 })
    expect(calls).toHaveLength(1)
    try {
      await chatCompletion([{ role: 'user', content: 'hi' }], {
        config: TEST_CONFIG,
        fetchImpl,
        retryDelayMs: 0,
      })
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('test-secret-key')
    }
  })

  it('retries once on 5xx and succeeds when the second call works', async () => {
    const { fetchImpl, calls } = mockFetch(async (call) =>
      call === 1 ? errorResponse(503) : okResponse('{"ok":true}'),
    )
    const result = await chatCompletion([{ role: 'user', content: 'hi' }], {
      config: TEST_CONFIG,
      fetchImpl,
      retryDelayMs: 0,
    })
    expect(result).toBe('{"ok":true}')
    expect(calls).toHaveLength(2)
  })

  it('fails after two 5xx responses', async () => {
    const { fetchImpl, calls } = mockFetch(async () => errorResponse(500))
    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], {
        config: TEST_CONFIG,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ code: 'LLM_HTTP_ERROR', status: 500 })
    expect(calls).toHaveLength(2)
  })

  it('retries network errors once and reports timeout for aborted requests', async () => {
    const networkOnce = mockFetch(async (call) => {
      if (call === 1) throw new Error('socket hang up')
      return okResponse('{"ok":true}')
    })
    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], {
        config: TEST_CONFIG,
        fetchImpl: networkOnce.fetchImpl,
        retryDelayMs: 0,
      }),
    ).resolves.toBe('{"ok":true}')

    const timeoutFetch = (async () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      throw error
    }) as typeof fetch
    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], {
        config: TEST_CONFIG,
        fetchImpl: timeoutFetch,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ code: 'LLM_TIMEOUT' })
  })

  it('fails with LLM_NOT_CONFIGURED when config is null', async () => {
    await expect(
      chatCompletion([{ role: 'user', content: 'hi' }], { config: null }),
    ).rejects.toMatchObject({ code: 'LLM_NOT_CONFIGURED' })
  })
})

describe('extraction helpers with repair retry', () => {
  it('sends system prompt + few-shot examples + recipe text', async () => {
    const { fetchImpl, calls } = mockFetch(async () => okResponse(JSON.stringify(validRecipe)))
    const recipe = await extractRecipeFromText('1 cup milk\n2 tbsp butter', {
      config: TEST_CONFIG,
      fetchImpl,
    })
    expect(recipe.dish_name).toBe('Test Dish')
    const body = JSON.parse(String(calls[0].init?.body)) as {
      messages: { role: string; content: unknown }[]
    }
    expect(body.messages[0].role).toBe('system')
    expect(body.messages[0].content).toBe(SYSTEM_PROMPT)
    const roles = body.messages.map((message) => message.role)
    expect(roles.filter((role) => role === 'assistant')).toHaveLength(2)
    expect(String(body.messages[body.messages.length - 1].content)).toContain(
      '1 cup milk\n2 tbsp butter',
    )
  })

  it('repairs invalid JSON once with schema errors and succeeds', async () => {
    const { fetchImpl, calls } = mockFetch(async (call) =>
      call === 1 ? okResponse('not json at all') : okResponse(JSON.stringify(validRecipe)),
    )
    const recipe = await extractRecipeFromText('1 cup milk', {
      config: TEST_CONFIG,
      fetchImpl,
      retryDelayMs: 0,
    })
    expect(recipe.ingredients).toHaveLength(2)
    expect(calls).toHaveLength(2)
    const secondBody = JSON.parse(String(calls[1].init?.body)) as {
      messages: { role: string; content: unknown }[]
    }
    const lastMessage = secondBody.messages[secondBody.messages.length - 1]
    expect(lastMessage.role).toBe('user')
    expect(String(lastMessage.content)).toContain('did not match the required schema')
  })

  it('fails with LLM_INVALID_RESPONSE when the repair also fails', async () => {
    const { fetchImpl, calls } = mockFetch(async () => okResponse('{"wrong": true}'))
    await expect(
      extractRecipeFromText('1 cup milk', {
        config: TEST_CONFIG,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ code: 'LLM_INVALID_RESPONSE' })
    expect(calls).toHaveLength(2)
  })

  it('caps typical-recipe confidence and adds the required uncertainty', async () => {
    const { fetchImpl } = mockFetch(async () =>
      okResponse(
        JSON.stringify({
          dish_name: 'Pancakes',
          servings: 4,
          ingredients: [
            { raw: '1 cup flour', name: 'flour', qty: 1, unit: 'cup', confidence: 0.95 },
          ],
          uncertainties: ['extra note'],
        }),
      ),
    )
    const recipe = await extractTypicalRecipe('Pancakes', { config: TEST_CONFIG, fetchImpl })
    expect(recipe.estimated).toBe(true)
    expect(recipe.ingredients[0].confidence).toBe(TYPICAL_RECIPE_CONFIDENCE_CAP)
    expect(recipe.uncertainties).toContain(TYPICAL_RECIPE_UNCERTAINTY)
    expect(recipe.uncertainties).toContain('extra note')
  })

  it('sends the image as a data URL content part', async () => {
    const { fetchImpl, calls } = mockFetch(async () => okResponse(JSON.stringify(validRecipe)))
    await extractRecipeFromImage('aGVsbG8=', 'image/png', { config: TEST_CONFIG, fetchImpl })
    const body = JSON.parse(String(calls[0].init?.body)) as {
      messages: { role: string; content: unknown }[]
    }
    const last = body.messages[body.messages.length - 1].content as {
      type: string
      image_url?: { url: string }
    }[]
    expect(Array.isArray(last)).toBe(true)
    expect(last.some((part) => part.type === 'image_url' && part.image_url?.url.startsWith('data:image/png;base64,'))).toBe(true)
  })

  it('throws LLM_NOT_CONFIGURED when no config is supplied', async () => {
    const options: LlmOptions = { config: null }
    await expect(extractRecipeFromText('1 cup milk', options)).rejects.toMatchObject({
      code: 'LLM_NOT_CONFIGURED',
    })
  })
})
