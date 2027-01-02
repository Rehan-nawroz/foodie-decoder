import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { createWorker } from 'tesseract.js'
import {
  MAX_IMAGE_BYTES,
  OcrError,
  detectImageMime,
  looksLikeLabelText,
  normalizeOcrText,
  ocrConfidenceCap,
  recognizeImage,
  validateImage,
} from '../server/services/ocr'

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
])
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
])

describe('image validation', () => {
  it('detects PNG, JPEG, and WebP magic bytes', () => {
    expect(detectImageMime(PNG_BYTES)).toBe('image/png')
    expect(detectImageMime(JPEG_BYTES)).toBe('image/jpeg')
    expect(detectImageMime(WEBP_BYTES)).toBe('image/webp')
    expect(detectImageMime(Buffer.from('GIF89a00000000'))).toBeNull()
    expect(detectImageMime(Buffer.alloc(0))).toBeNull()
  })

  it('accepts valid images and rejects empty, oversized, or unsupported ones', () => {
    expect(validateImage(PNG_BYTES, 'image/png')).toEqual({ mime: 'image/png' })
    expect(validateImage(JPEG_BYTES)).toEqual({ mime: 'image/jpeg' })
    expect(() => validateImage(Buffer.alloc(0))).toThrow(OcrError)
    expect(() => validateImage(Buffer.alloc(MAX_IMAGE_BYTES + 1))).toThrow(OcrError)
    expect(() => validateImage(Buffer.from('not an image at all'))).toThrow(OcrError)
    expect(() => validateImage(PNG_BYTES, 'image/gif')).toThrow(OcrError)
    try {
      validateImage(Buffer.alloc(MAX_IMAGE_BYTES + 1))
    } catch (error) {
      expect((error as OcrError).code).toBe('IMAGE_TOO_LARGE')
    }
  })
})

describe('label detection and OCR confidence', () => {
  it('recognizes nutrition-label text but not recipe text with quantities', () => {
    expect(looksLikeLabelText('Nutrition Facts\nServing size 2 tbsp\nCalories 190')).toBe(true)
    expect(looksLikeLabelText('Ingredients: sugar, wheat flour, milk, soy lecithin')).toBe(true)
    expect(looksLikeLabelText('Allergens: milk, soy')).toBe(true)
    expect(
      looksLikeLabelText('Ingredients:\n2 tbsp butter\n1 cup whole milk\n1 tsp salt'),
    ).toBe(false)
    expect(looksLikeLabelText('Chicken Tikka Masala\nServes 4\n2 tbsp butter\n1 cup milk')).toBe(
      false,
    )
    expect(looksLikeLabelText('')).toBe(false)
  })

  it('maps OCR confidence to ingredient confidence caps', () => {
    expect(ocrConfidenceCap(0)).toBe(0.5)
    expect(ocrConfidenceCap(59.9)).toBe(0.5)
    expect(ocrConfidenceCap(60)).toBe(0.7)
    expect(ocrConfidenceCap(79.9)).toBe(0.7)
    expect(ocrConfidenceCap(80)).toBe(0.85)
    expect(ocrConfidenceCap(99)).toBe(0.85)
  })

  it('normalizes OCR whitespace', () => {
    expect(normalizeOcrText('  1  cup   milk  \r\n\n\n\n2 tbsp butter\n')).toBe(
      '1 cup milk\n\n2 tbsp butter',
    )
  })
})

describe('recognizeImage', () => {
  it('uses tesseract.js, returns normalized text/confidence, and terminates the worker', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'foodie-ocr-'))
    try {
      const terminate = vi.fn(async () => undefined)
      const recognize = vi.fn(async () => ({
        data: { text: ' 1 cup milk \n\n\n2 tbsp butter ', confidence: 88 },
      }))
      const createWorkerImpl = vi.fn(async () => ({ recognize, terminate })) as unknown as typeof createWorker
      const result = await recognizeImage(PNG_BYTES, { cachePath: dir, createWorkerImpl })
      expect(result).toEqual({ text: '1 cup milk\n\n2 tbsp butter', confidence: 88 })
      expect(createWorkerImpl).toHaveBeenCalledWith('eng', 1, expect.objectContaining({ cachePath: dir }))
      expect(terminate).toHaveBeenCalledTimes(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('wraps worker failures as OcrError and still terminates the worker', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'foodie-ocr-'))
    try {
      const terminate = vi.fn(async () => undefined)
      const createWorkerImpl = vi.fn(async () => ({
        recognize: vi.fn(async () => {
          throw new Error('wasm crashed')
        }),
        terminate,
      })) as unknown as typeof createWorker
      await expect(
        recognizeImage(PNG_BYTES, { cachePath: dir, createWorkerImpl }),
      ).rejects.toMatchObject({ code: 'OCR_FAILED' })
      expect(terminate).toHaveBeenCalledTimes(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('skips the OCR worker on Vercel so vision fallback can run', async () => {
    const previous = process.env.VERCEL
    process.env.VERCEL = '1'
    try {
      const createWorkerImpl = vi.fn() as unknown as typeof createWorker
      await expect(recognizeImage(PNG_BYTES, { createWorkerImpl })).rejects.toMatchObject({
        code: 'OCR_FAILED',
      })
      expect(createWorkerImpl).not.toHaveBeenCalled()
    } finally {
      if (previous === undefined) delete process.env.VERCEL
      else process.env.VERCEL = previous
    }
  })
})
