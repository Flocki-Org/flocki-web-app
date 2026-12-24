import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

it('serves the SPA on the old Render host and leaves /api routing to the church host', () => {
  const renderYaml = readFileSync(resolve(root, 'render.yaml'), 'utf8')
  expect(renderYaml).toContain('source: /*')
  expect(renderYaml).toContain('destination: /index.html')
  expect(renderYaml).toContain('name: flocki-admin')
  expect(renderYaml).not.toContain('flocki-api.onrender.com/browser-auth')
})

it('documents same-origin /api browser calls and the Keep me signed in label', () => {
  const deployment = readFileSync(resolve(root, 'docs/deployment.md'), 'utf8')
  expect(deployment).toContain('GET /api/browser-auth/status')
  expect(deployment).toContain('/api/website-api/website')
  expect(readFileSync(resolve(root, 'src/views/LoginView.vue'), 'utf8')).toContain('Keep me signed in')
  expect(deployment).not.toContain('Keep me signed in for 14 days')
  expect(deployment).not.toContain('https://flocki-api.onrender.com/browser-auth/*')
})
