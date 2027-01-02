import { mkdirSync } from 'node:fs'
import { createWorker } from 'tesseract.js'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number]

export type OcrErrorCode = 'INVALID_IMAGE' | 'IMAGE_TOO_LARGE' | 'UNSUPPORTED_IMAGE' | 'OCR_FAILED'

export class OcrError extends Error {
  code: OcrErrorCode

  constructor(code: OcrErrorCode, message: string) {
    super(message)
    this.name = 'OcrError'
    this.code = code
  }
}

export function detectImageMime(buffer: Buffer): AllowedImageMime | null {
  if (!buffer || buffer.length < 12) return null
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

export function validateImage(
  buffer: Buffer,
  declaredMime?: string,
): { mime: AllowedImageMime } {
  if (!buffer || buffer.length === 0) {
    throw new OcrError('INVALID_IMAGE', 'Image is empty')
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new OcrError('IMAGE_TOO_LARGE', 'Image is larger than 5 MB')
  }
  const detected = detectImageMime(buffer)
  if (!detected) {
    throw new OcrError('UNSUPPORTED_IMAGE', 'Unsupported image type — use JPG, PNG, or WebP')
  }
  if (declaredMime && !(ALLOWED_IMAGE_MIMES as readonly string[]).includes(declaredMime)) {
    throw new OcrError('UNSUPPORTED_IMAGE', 'Unsupported image type — use JPG, PNG, or WebP')
  }
  return { mime: detected }
}

export function looksLikeLabelText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  if (/nutrition\s+facts|supplement\s+facts|daily\s+value/i.test(trimmed)) return true
  const quantityLines = trimmed
    .split(/\r?\n/)
    .filter((line) => /\b\d+(?:[.,]\d+)?\s*(?:g|kg|mg|ml|l|oz|lb|cups?|tbsp|tsp|tablespoons?|teaspoons?|cloves?|pieces?|slices?|cans?)\b/i.test(line))
    .length
  if (/allergens?\s*:/i.test(trimmed) && quantityLines < 2) return true
  if (/^ingredients\s*:/im.test(trimmed) && quantityLines < 2) return true
  return false
}

export function ocrConfidenceCap(confidence: number): number {
  if (confidence < 60) return 0.5
  if (confidence < 80) return 0.7
  return 0.85
}

export function normalizeOcrText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface OcrResult {
  text: string
  confidence: number
}

export interface OcrOptions {
  cachePath?: string
  createWorkerImpl?: typeof createWorker
}

export async function recognizeImage(
  buffer: Buffer,
  options: OcrOptions = {},
): Promise<OcrResult> {
  if (process.env.VERCEL) {
    throw new OcrError('OCR_FAILED', "We couldn't read the image clearly")
  }
  const cachePath = options.cachePath ?? '.cache/tesseract'
  try {
    mkdirSync(cachePath, { recursive: true })
  } catch {
    // cache directory is best-effort
  }
  const factory = options.createWorkerImpl ?? createWorker
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null
  try {
    worker = await factory('eng', 1, { cachePath })
    const { data } = await worker.recognize(buffer)
    return {
      text: normalizeOcrText(data.text ?? ''),
      confidence: typeof data.confidence === 'number' && Number.isFinite(data.confidence) ? data.confidence : 0,
    }
  } catch (error) {
    if (error instanceof OcrError) throw error
    throw new OcrError('OCR_FAILED', "We couldn't read the image clearly")
  } finally {
    if (worker) {
      try {
        await worker.terminate()
      } catch {
        // ignore worker cleanup failures
      }
    }
  }
}
