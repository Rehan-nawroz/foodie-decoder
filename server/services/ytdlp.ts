import { spawn } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const ALLOWED_VIDEO_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'tiktok.com',
  'www.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
] as const

export type VideoPlatform = 'youtube' | 'tiktok'

export interface ValidatedVideoUrl {
  url: string
  platform: VideoPlatform
  host: string
}

export function validateVideoUrl(raw: string): ValidatedVideoUrl | null {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  if (parsed.username || parsed.password) return null
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (!(ALLOWED_VIDEO_HOSTS as readonly string[]).includes(host)) return null
  const platform: VideoPlatform =
    host === 'youtu.be' || host.endsWith('youtube.com') ? 'youtube' : 'tiktok'
  return { url: parsed.toString(), platform, host }
}

export type YtdlpErrorCode =
  | 'URL_NOT_ALLOWED'
  | 'YTDLP_MISSING'
  | 'YTDLP_TIMEOUT'
  | 'YTDLP_FAILED'
  | 'NO_CONTENT'

export class YtdlpError extends Error {
  code: YtdlpErrorCode

  constructor(code: YtdlpErrorCode, message: string) {
    super(message)
    this.name = 'YtdlpError'
    this.code = code
  }
}

export interface YtdlpRunResult {
  stdout: string
  stderr: string
  code: number | null
  timedOut: boolean
  spawnError?: string
}

export type YtdlpRunner = (
  args: string[],
  options: { timeoutMs: number },
) => Promise<YtdlpRunResult>

export interface YtdlpResult {
  title: string
  description: string
  transcript: string
  platform: VideoPlatform
}

export interface YtdlpOptions {
  runner?: YtdlpRunner
  timeoutMs?: number
  executable?: string
}

export function buildYtdlpArgs(url: string, outputTemplate: string): string[] {
  return [
    '--ignore-config',
    '--js-runtimes',
    'node',
    '--remote-components',
    'ejs:github',
    '--skip-download',
    '--write-auto-subs',
    '--write-subs',
    '--sub-langs',
    'en.*',
    '--sub-format',
    'vtt',
    '--no-playlist',
    '--socket-timeout',
    '15',
    '--no-warnings',
    '--print',
    '%(title)s',
    '--print',
    '%(description)s',
    '-o',
    outputTemplate,
    url,
  ]
}

export function createSpawnRunner(executable = process.env.YTDLP_PATH || 'yt-dlp'): YtdlpRunner {
  return (args, options) =>
    new Promise<YtdlpRunResult>((resolve) => {
      let stdout = ''
      let stderr = ''
      let settled = false
      let timedOut = false

      const finish = (result: YtdlpRunResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(result)
      }

      let child: ReturnType<typeof spawn>
      try {
        child = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      } catch (error) {
        resolve({
          stdout: '',
          stderr: '',
          code: null,
          timedOut: false,
          spawnError: error instanceof Error ? error.message : 'spawn failed',
        })
        return
      }

      const timer = setTimeout(() => {
        timedOut = true
        try {
          child.kill('SIGKILL')
        } catch {
          // ignore kill failures
        }
        finish({ stdout, stderr, code: null, timedOut: true })
      }, options.timeoutMs)

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdout.length < 400_000) stdout += chunk.toString('utf8')
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < 400_000) stderr += chunk.toString('utf8')
      })
      child.on('error', (error: NodeJS.ErrnoException) => {
        finish({
          stdout,
          stderr,
          code: null,
          timedOut,
          spawnError: error.code ?? error.message,
        })
      })
      child.on('close', (code) => {
        finish({ stdout, stderr, code, timedOut })
      })
    })
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
}

export function parseVtt(vtt: string): string {
  const lines = vtt.replace(/^\uFEFF/, '').split(/\r?\n/)
  const cueTexts: string[] = []
  let lastLine = ''

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (/^WEBVTT\b/i.test(line)) continue
    if (/^(Kind|Language):/i.test(line)) continue
    if (/^(NOTE|STYLE|REGION)\b/i.test(line)) continue
    if (line.includes('-->')) continue
    if (/^\d+$/.test(line)) continue
    const cleaned = decodeEntities(
      line
        .replace(/<[^>]+>/g, '')
        .replace(/\{\\[^}]+\}/g, '')
        .trim(),
    )
    if (!cleaned) continue
    if (/^\[(music|applause|laughter|silence)\]$/i.test(cleaned)) continue
    if (cleaned === lastLine) continue
    cueTexts.push(cleaned)
    lastLine = cleaned
  }

  return cueTexts.join(' ').replace(/\s+/g, ' ').trim()
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars).trimEnd()}…`
}

export const YTDLP_TIMEOUT_MS = 30_000
export const MAX_TRANSCRIPT_CHARS = 12_000

export async function getVideoText(
  rawUrl: string,
  options: YtdlpOptions = {},
): Promise<YtdlpResult> {
  const validated = validateVideoUrl(rawUrl)
  if (!validated) {
    throw new YtdlpError('URL_NOT_ALLOWED', 'Only YouTube and TikTok links are supported')
  }

  const runner = options.runner ?? createSpawnRunner(options.executable)
  const timeoutMs = options.timeoutMs ?? YTDLP_TIMEOUT_MS
  const dir = await mkdtemp(join(tmpdir(), 'foodie-ytdlp-'))
  try {
    const outputTemplate = join(dir, 'sub.%(ext)s')
    let result: YtdlpRunResult
    try {
      result = await runner(buildYtdlpArgs(validated.url, outputTemplate), { timeoutMs })
    } catch {
      throw new YtdlpError('YTDLP_FAILED', "Couldn't read that link automatically")
    }

    if (result.spawnError) {
      throw new YtdlpError('YTDLP_MISSING', 'Video reader is not available on this server')
    }
    if (result.timedOut) {
      throw new YtdlpError('YTDLP_TIMEOUT', 'Reading the link timed out')
    }
    if (result.code !== 0) {
      throw new YtdlpError('YTDLP_FAILED', "Couldn't read that link automatically")
    }

    const lines = result.stdout.split(/\r?\n/)
    const title = (lines.shift() ?? '').trim()
    const description = lines.join('\n').trim()

    let transcript = ''
    let files: string[] = []
    try {
      files = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith('.vtt')).sort()
    } catch {
      files = []
    }
    for (const file of files) {
      try {
        const vtt = await readFile(join(dir, file), 'utf8')
        const parsed = parseVtt(vtt)
        if (parsed.length > transcript.length) transcript = parsed
      } catch {
        // ignore unreadable subtitle files
      }
    }

    if (!title && !description && !transcript) {
      throw new YtdlpError('NO_CONTENT', "Couldn't read that link automatically")
    }

    return {
      title: truncateText(title, 300),
      description: truncateText(description, MAX_TRANSCRIPT_CHARS),
      transcript: truncateText(transcript, MAX_TRANSCRIPT_CHARS),
      platform: validated.platform,
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

export function combineVideoText(result: YtdlpResult): string {
  const parts: string[] = []
  if (result.title) parts.push(`Title: ${result.title}`)
  if (result.description) parts.push(`Description:\n${result.description}`)
  if (result.transcript) parts.push(`Transcript:\n${result.transcript}`)
  return truncateText(parts.join('\n\n'), 16_000)
}
