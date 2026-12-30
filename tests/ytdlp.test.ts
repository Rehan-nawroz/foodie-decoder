import { existsSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  YtdlpError,
  buildYtdlpArgs,
  combineVideoText,
  getVideoText,
  parseVtt,
  validateVideoUrl,
  type YtdlpRunner,
} from '../server/services/ytdlp'

describe('validateVideoUrl', () => {
  it('accepts YouTube and TikTok hosts over http(s)', () => {
    expect(validateVideoUrl('https://www.youtube.com/watch?v=abc')?.platform).toBe('youtube')
    expect(validateVideoUrl('https://youtu.be/abc')?.platform).toBe('youtube')
    expect(validateVideoUrl('https://m.youtube.com/watch?v=abc')?.platform).toBe('youtube')
    expect(validateVideoUrl('https://www.tiktok.com/@user/video/123')?.platform).toBe('tiktok')
    expect(validateVideoUrl('https://vm.tiktok.com/abc/')?.platform).toBe('tiktok')
  })

  it('rejects other hosts, protocols, credentials, and garbage', () => {
    expect(validateVideoUrl('https://example.com/recipe')).toBeNull()
    expect(validateVideoUrl('https://youtube.com.evil.test/watch?v=abc')).toBeNull()
    expect(validateVideoUrl('ftp://youtube.com/watch?v=abc')).toBeNull()
    expect(validateVideoUrl('javascript:alert(1)')).toBeNull()
    expect(validateVideoUrl('https://user:pass@youtube.com/watch?v=abc')).toBeNull()
    expect(validateVideoUrl('not a url')).toBeNull()
    expect(validateVideoUrl('')).toBeNull()
  })
})

describe('parseVtt', () => {
  it('strips headers, timestamps, cue ids, tags, and repeated caption lines', () => {
    const vtt = `WEBVTT
Kind: captions

NOTE this is a comment

1
00:00:00.000 --> 00:00:02.000 align:start position:0%
<v Chef>Hello &amp; welcome

2
00:00:02.000 --> 00:00:04.000
Hello &amp; welcome

3
00:00:04.000 --> 00:00:06.000
today we make <c.color>tikka</c> masala

[Music]
`
    expect(parseVtt(vtt)).toBe('Hello & welcome today we make tikka masala')
  })

  it('returns an empty string for empty input', () => {
    expect(parseVtt('')).toBe('')
    expect(parseVtt('WEBVTT\n')).toBe('')
  })
})

describe('yt-dlp args and getVideoText', () => {
  it('builds safe allowlisted args with node runtime and VTT subtitles', () => {
    const args = buildYtdlpArgs('https://www.youtube.com/watch?v=abc', '/tmp/sub.%(ext)s')
    expect(args).toContain('--ignore-config')
    expect(args).toContain('--js-runtimes')
    expect(args).toContain('node')
    expect(args).toContain('--remote-components')
    expect(args).toContain('ejs:github')
    expect(args).toContain('--skip-download')
    expect(args).toContain('--write-auto-subs')
    expect(args).toContain('--sub-langs')
    expect(args).toContain('en.*')
    expect(args).toContain('--no-playlist')
    expect(args[args.length - 1]).toBe('https://www.youtube.com/watch?v=abc')
    expect(args[args.indexOf('-o') + 1]).toBe('/tmp/sub.%(ext)s')
  })

  it('returns title, description, transcript, and platform from a successful run and cleans up', async () => {
    let outputDir = ''
    const runner: YtdlpRunner = async (args) => {
      const template = args[args.indexOf('-o') + 1]
      outputDir = dirname(template)
      writeFileSync(template.replace('%(ext)s', 'en.vtt'), 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n2 tbsp butter\n', 'utf8')
      return {
        stdout: 'My Recipe\nLine one of description\nLine two\n',
        stderr: '',
        code: 0,
        timedOut: false,
      }
    }
    const result = await getVideoText('https://www.youtube.com/watch?v=abc', { runner })
    expect(result).toEqual({
      title: 'My Recipe',
      description: 'Line one of description\nLine two',
      transcript: '2 tbsp butter',
      platform: 'youtube',
    })
    expect(existsSync(outputDir)).toBe(false)
  })

  it('maps spawn errors, timeouts, nonzero exits, and empty output to YtdlpError codes', async () => {
    const url = 'https://youtu.be/abc'
    await expect(
      getVideoText(url, {
        runner: async () => ({ stdout: '', stderr: '', code: null, timedOut: false, spawnError: 'ENOENT' }),
      }),
    ).rejects.toMatchObject({ code: 'YTDLP_MISSING' })

    await expect(
      getVideoText(url, {
        runner: async () => ({ stdout: '', stderr: '', code: null, timedOut: true }),
      }),
    ).rejects.toMatchObject({ code: 'YTDLP_TIMEOUT' })

    await expect(
      getVideoText(url, {
        runner: async () => ({ stdout: '', stderr: 'ERROR secret stack', code: 1, timedOut: false }),
      }),
    ).rejects.toMatchObject({ code: 'YTDLP_FAILED' })

    await expect(
      getVideoText(url, {
        runner: async () => ({ stdout: '', stderr: '', code: 0, timedOut: false }),
      }),
    ).rejects.toMatchObject({ code: 'NO_CONTENT' })

    await expect(
      getVideoText(url, {
        runner: async () => {
          throw new Error('boom')
        },
      }),
    ).rejects.toMatchObject({ code: 'YTDLP_FAILED' })

    await expect(getVideoText('https://example.com/x')).rejects.toMatchObject({
      code: 'URL_NOT_ALLOWED',
    })
    await expect(getVideoText('https://example.com/x')).rejects.toBeInstanceOf(YtdlpError)
  })

  it('combines title, description, and transcript for the LLM', () => {
    const text = combineVideoText({
      title: 'Recipe',
      description: '2 tbsp butter\n1 cup milk',
      transcript: 'Today we cook',
      platform: 'youtube',
    })
    expect(text).toContain('Title: Recipe')
    expect(text).toContain('Description:\n2 tbsp butter')
    expect(text).toContain('Transcript:\nToday we cook')
  })
})
