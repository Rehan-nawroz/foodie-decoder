import { describe, expect, it } from 'vitest'
import { app } from '../server/app'
import {
  APP_NAME,
  APP_VERSION,
  DISCLAIMER,
  NEVER_SAFE_OK_COPY,
  OFF_ATTRIBUTION,
} from '../shared/constants'

describe('phase 0 smoke tests', () => {
  it('GET /api/health returns ok with app metadata', async () => {
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      ok: boolean
      name: string
      version: string
      time: string
    }
    expect(body.ok).toBe(true)
    expect(body.name).toBe(APP_NAME)
    expect(body.version).toBe(APP_VERSION)
    expect(Number.isNaN(Date.parse(body.time))).toBe(false)
  })

  it('GET /api/meta exposes sources and disclaimer', async () => {
    const res = await app.request('/api/meta')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      track: string
      disclaimer: string
      attribution: { fdc: string; off: string }
    }
    expect(body.track).toContain('Nutrition & Food Security')
    expect(body.disclaimer).toBe(DISCLAIMER)
    expect(body.attribution.fdc).toContain('FoodData Central')
    expect(body.attribution.off).toBe(OFF_ATTRIBUTION)
  })

  it('unknown /api routes return JSON 404', async () => {
    const res = await app.request('/api/does-not-exist')
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('NOT_FOUND')
  })

  it('OK copy never uses the word safe', () => {
    expect(NEVER_SAFE_OK_COPY.toLowerCase()).not.toMatch(/\bsafe\b/)
    expect(NEVER_SAFE_OK_COPY).toBe('No known conflict — still check the label.')
  })

  it('disclaimer states this is not medical advice', () => {
    expect(DISCLAIMER.toLowerCase()).toContain('not medical advice')
    expect(DISCLAIMER.toLowerCase()).toContain('check the product label')
  })
})
