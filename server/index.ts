import { serve } from '@hono/node-server'
import { app } from './app'
import { APP_NAME } from '../shared/constants'

try {
  process.loadEnvFile('.env')
} catch {
  // .env is optional in dev; env vars may come from the shell
}

const port = Number(process.env.PORT ?? 8787)

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`${APP_NAME} API listening on http://localhost:${info.port}`)
})
