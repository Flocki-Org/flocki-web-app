import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

it('rewrites hosted /browser-auth requests to the API before the SPA fallback', () => {
  const renderYaml = readFileSync(resolve(root, 'render.yaml'), 'utf8')
  const browserAuth = renderYaml.indexOf('source: /browser-auth/*')
  const spaFallback = renderYaml.indexOf('source: /*')
  expect(browserAuth).toBeGreaterThan(-1)
  expect(spaFallback).toBeGreaterThan(browserAuth)
  expect(renderYaml).toContain('destination: https://flocki-api.onrender.com/browser-auth/*')
  expect(renderYaml).toContain('destination: /index.html')
  expect(renderYaml).toContain('name: flocki-admin')
})

it('documents the same hosted rewrite and the Keep me signed in label', () => {
  const deployment = readFileSync(resolve(root, 'docs/deployment.md'), 'utf8')
  expect(deployment).toContain('| Rewrite | `/browser-auth/*` | `https://flocki-api.onrender.com/browser-auth/*` |')
  expect(deployment).toContain('Keep me signed in')
  expect(deployment).not.toContain('Keep me signed in for 14 days')
})
