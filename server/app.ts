import { existsSync } from 'node:fs'
import { Hono } from 'hono'
import { serveStatic } from '@hono/node-server/serve-static'
import {
  APP_NAME,
  APP_VERSION,
  DISCLAIMER,
  FDC_CITATION,
  OFF_ATTRIBUTION,
  TRACK_LABEL,
} from '../shared/constants'

export function createApp() {
  const app = new Hono()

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

  app.all('/api/*', (c) =>
    c.json({ error: { code: 'NOT_FOUND', message: 'API route not found' } }, 404),
  )

  if (existsSync('./dist/index.html')) {
    app.use('/*', serveStatic({ root: './dist' }))
    app.get('*', serveStatic({ path: './dist/index.html' }))
  }

  return app
}

export const app = createApp()
