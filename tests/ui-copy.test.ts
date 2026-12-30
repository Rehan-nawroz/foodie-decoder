import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NEVER_SAFE_OK_COPY } from '../shared/constants'
import App from '../src/App'

const ROOT = process.cwd()
const FORBIDDEN =
  /\b(safe|safety|allergy[\s-]?free|guaranteed|risk[\s-]?free|cure|diagnos(e|is|ed))\b|100\s?%/i
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

const srcFiles = walk(join(ROOT, 'src'))
const copyFiles = [
  ...srcFiles.filter((file) => file.endsWith('.ts') || file.endsWith('.tsx')),
  join(ROOT, 'index.html'),
  join(ROOT, 'package.json'),
]
const tsxFiles = srcFiles.filter((file) => file.endsWith('.tsx'))
const sharedFiles = walk(join(ROOT, 'shared')).filter((file) => file.endsWith('.ts'))
const dataFiles = walk(join(ROOT, 'data')).filter((file) => file.endsWith('.json'))
// server/services/llm.ts holds the extraction system prompt, which tells the model not to
// judge whether a recipe is safe; every other server string is user-facing copy.
const serverFiles = walk(join(ROOT, 'server')).filter(
  (file) => file.endsWith('.ts') && !file.endsWith('llm.ts'),
)

describe('UI copy and design token scan', () => {
  it('finds the expected UI source files', () => {
    expect(srcFiles.some((file) => file.endsWith('App.tsx'))).toBe(true)
    expect(srcFiles.some((file) => file.endsWith('HouseholdScreen.tsx'))).toBe(true)
    expect(srcFiles.some((file) => file.endsWith('InputScreen.tsx'))).toBe(true)
    expect(srcFiles.some((file) => file.endsWith('ReviewScreen.tsx'))).toBe(true)
    expect(srcFiles.some((file) => file.endsWith('VerdictScreen.tsx'))).toBe(true)
    expect(srcFiles.some((file) => file.endsWith('SwapsScreen.tsx'))).toBe(true)
  })

  it('never uses forbidden verdict or claim words in src/, index.html, or package.json', () => {
    for (const file of copyFiles) {
      const text = readFileSync(file, 'utf8')
      const match = text.match(FORBIDDEN)
      expect(match, `forbidden copy "${match?.[0]}" in ${relative(ROOT, file)}`).toBeNull()
    }
  })

  it('never uses forbidden claim words in shared copy, data notes, or server messages', () => {
    const files = [...sharedFiles, ...dataFiles, ...serverFiles]
    expect(files.length).toBeGreaterThan(10)
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      const match = text.match(FORBIDDEN)
      expect(match, `forbidden copy "${match?.[0]}" in ${relative(ROOT, file)}`).toBeNull()
    }
  })

  it('uses design tokens instead of raw hex colors in TSX components', () => {
    for (const file of tsxFiles) {
      const text = readFileSync(file, 'utf8')
      const match = text.match(RAW_HEX)
      expect(match, `raw hex "${match?.[0]}" in ${relative(ROOT, file)}`).toBeNull()
    }
  })

  it('keeps the exact OK copy with no forbidden words', () => {
    expect(NEVER_SAFE_OK_COPY).toBe('No known conflict — still check the label.')
    expect(NEVER_SAFE_OK_COPY).not.toMatch(FORBIDDEN)
  })

  it('server-renders the app shell and household screen without forbidden copy', () => {
    const html = renderToString(createElement(App))
    expect(html).toContain('Who are we cooking for?')
    expect(html).toContain('Load demo household')
    expect(html).toContain('Profiles stay on this device')
    expect(html).toContain('Sources')
    expect(html).toContain('not medical advice')
    expect(html).not.toMatch(FORBIDDEN)
    expect((html.match(/<h1/g) ?? []).length).toBe(1)
  })
})
