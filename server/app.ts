import { existsSync } from 'node:fs'
import { Hono, type Context } from 'hono'
import { serveStatic } from '@hono/node-server/serve-static'
import { z } from 'zod'
import {
  APP_NAME,
  APP_VERSION,
  DISCLAIMER,
  FDC_CITATION,
  OFF_ATTRIBUTION,
  TRACK_LABEL,
} from '../shared/constants'
import { EXTRACT_TYPES, type ExtractRequest } from '../shared/api'
import {
  extractRecipe,
  ExtractError,
  type ExtractDeps,
} from './services/extract'
import { fetchOffProduct, isValidBarcode, OffError, type OffDeps } from './services/off'
import {
  normalizeResolveNames,
  resolveNames,
  type ResolveDeps,
} from './services/resolve'
import {
  createRateLimiter,
  DEFAULT_RATE_LIMIT,
  DEFAULT_RATE_WINDOW_MS,
  type RateLimiter,
} from './services/ratelimit'

export interface AppOptions {
  extractDeps?: ExtractDeps
  offDeps?: OffDeps
  resolveDeps?: ResolveDeps
  rateLimit?: { limit?: number; windowMs?: number } | false
}

const MAX_BODY_CHARS = 10_000_000

const extractRequestSchema = z.object({
  type: z.enum(EXTRACT_TYPES),
  url: z.string().optional(),
  text: z.string().optional(),
  dishName: z.string().optional(),
  imageBase64: z.string().optional(),
  imageMime: z.string().optional(),
})

const productRequestSchema = z.object({
  barcode: z.string().trim().min(1).max(32),
})

const resolveRequestSchema = z.object({
  names: z.array(z.string().trim().min(1).max(200)).min(1).max(30),
})

function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = c.req.header('x-real-ip')?.trim()
  return realIp || 'local'
}

async function readJsonBody(c: Context): Promise<unknown> {
  const raw = await c.req.text()
  if (raw.length > MAX_BODY_CHARS) {
    throw new ExtractError('INVALID_INPUT', 'Request body is too large.', 413, 'paste')
  }
  if (!raw.trim()) {
    throw new ExtractError('INVALID_INPUT', 'Request body is required.', 400, 'paste')
  }
  try {
    return JSON.parse(raw) as unknown
  } catch {
    throw new ExtractError('INVALID_INPUT', 'Request body must be valid JSON.', 400, 'paste')
  }
}

function errorResponse(c: Context, error: unknown) {
  if (error instanceof ExtractError) {
    return c.json(
      {
        error: {
          code: error.code,
          message: error.message,
          fallback: error.fallback,
          ...(error.partialText ? { partialText: error.partialText } : {}),
        },
      },
      error.status as 400 | 413 | 415 | 422,
    )
  }
  if (error instanceof OffError) {
    if (error.code === 'OFF_INVALID_BARCODE') {
      return c.json(
        {
          error: {
            code: 'INVALID_BARCODE',
            message: 'Enter a barcode with 8 to 14 digits.',
            fallback: 'manual',
          },
        },
        400,
      )
    }
    return c.json(
      {
        error: {
          code: error.code === 'OFF_TIMEOUT' ? 'OFF_TIMEOUT' : 'OFF_UNAVAILABLE',
          message:
            'Open Food Facts is unavailable right now. Enter the ingredients manually or try again.',
          fallback: 'manual',
        },
      },
      502,
    )
  }
  return c.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong. Paste the recipe text instead.',
        fallback: 'paste',
      },
    },
    500,
  )
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono()
  const limiter: RateLimiter | null =
    options.rateLimit === false
      ? null
      : createRateLimiter({
          limit: options.rateLimit?.limit ?? DEFAULT_RATE_LIMIT,
          windowMs: options.rateLimit?.windowMs ?? DEFAULT_RATE_WINDOW_MS,
        })

  const rateLimit = async (c: Context, next: () => Promise<void>) => {
    if (!limiter) {
      await next()
      return
    }
    const result = limiter.check(clientIp(c))
    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfterSec))
      return c.json(
        {
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many requests — wait a few minutes and try again, or paste the recipe text instead.',
            fallback: 'paste',
          },
        },
        429,
      )
    }
    await next()
  }

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      name: APP_NAME,
      version: APP_VERSION,
      time: new Date().toISOString(),
    }),
  )

  app.get('/api/meta', (c) =>
    c.json({
      name: APP_NAME,
      version: APP_VERSION,
      track: TRACK_LABEL,
      disclaimer: DISCLAIMER,
      attribution: {
        fdc: FDC_CITATION,
        off: OFF_ATTRIBUTION,
      },
    }),
  )

  app.use('/api/extract', rateLimit)
  app.post('/api/extract', async (c) => {
    try {
      const body = await readJsonBody(c)
      const parsed = extractRequestSchema.safeParse(body)
      if (!parsed.success) {
        return c.json(
          {
            error: {
              code: 'INVALID_INPUT',
              message: 'Check the request fields and try again.',
              fallback: 'paste',
            },
          },
          400,
        )
      }
      const result = await extractRecipe(parsed.data as ExtractRequest, options.extractDeps)
      return c.json(result)
    } catch (error) {
      return errorResponse(c, error)
    }
  })

  app.use('/api/product', rateLimit)
  app.use('/api/product/*', rateLimit)
  app.post('/api/product', async (c) => {
    try {
      const body = await readJsonBody(c)
      const parsed = productRequestSchema.safeParse(body)
      if (!parsed.success || !isValidBarcode(parsed.data.barcode)) {
        return c.json(
          {
            error: {
              code: 'INVALID_BARCODE',
              message: 'Enter a barcode with 8 to 14 digits.',
              fallback: 'manual',
            },
          },
          400,
        )
      }
      const result = await fetchOffProduct(parsed.data.barcode, options.offDeps)
      return c.json(result)
    } catch (error) {
      return errorResponse(c, error)
    }
  })

  app.get('/api/product/:barcode', async (c) => {
    const barcode = c.req.param('barcode') ?? ''
    if (!isValidBarcode(barcode)) {
      return c.json(
        {
          error: {
            code: 'INVALID_BARCODE',
            message: 'Enter a barcode with 8 to 14 digits.',
            fallback: 'manual',
          },
        },
        400,
      )
    }
    try {
      const result = await fetchOffProduct(barcode, options.offDeps)
      return c.json(result)
    } catch (error) {
      return errorResponse(c, error)
    }
  })

  app.use('/api/resolve', rateLimit)
  app.post('/api/resolve', async (c) => {
    try {
      const body = await readJsonBody(c)
      const parsed = resolveRequestSchema.safeParse(body)
      if (!parsed.success) {
        return c.json(
          {
            error: {
              code: 'INVALID_INPUT',
              message: 'Send between 1 and 30 ingredient names.',
              fallback: 'manual',
            },
          },
          400,
        )
      }
      const names = normalizeResolveNames(parsed.data.names)
      if (names.length === 0) {
        return c.json({ results: [] })
      }
      const results = await resolveNames(names, options.resolveDeps)
      return c.json({ results })
    } catch (error) {
      return errorResponse(c, error)
    }
  })

  app.all('/api/*', (c) =>
    c.json({ error: { code: 'NOT_FOUND', message: 'API route not found' } }, 404),
  )

  app.onError((error, c) => errorResponse(c, error))

  if (existsSync('./dist/index.html')) {
    app.use('/*', serveStatic({ root: './dist' }))
    app.get('*', serveStatic({ path: './dist/index.html' }))
  }

  return app
}

export const app = createApp()
