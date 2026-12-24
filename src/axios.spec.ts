import type { AxiosInstance } from 'axios'
import { afterEach, expect, it, vi } from 'vitest'

// A real Axios instance with a local adapter, isolated from the other suites.
vi.mock('axios', async (load) => {
  const actual = await load<typeof import('axios')>()
  return { ...actual, default: actual.default.create() }
})
let client: AxiosInstance | undefined
async function api(env?: Window['_env_']) {
  window._env_ = env
  vi.resetModules()
  client = (await import('./axios')).axios
  return client
}
afterEach(() => {
  client?.interceptors.request.clear()
  client?.interceptors.response.clear()
  delete window._env_
  vi.unstubAllEnvs()
})

it('sends browser API calls through the same-origin /api path', async () => {
  const client = await api({ APP_API_PROTOCOL: 'https', APP_API_URL: 'api.example.org', APP_API_PORT: '443' })
  expect(client.getUri({ url: '/ministry-rosters' })).toBe('/api/ministry-rosters')
})
it('ignores a direct local API origin and a build-time API host', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://build.example.org')
  const local = await api({ APP_API_PROTOCOL: 'http', APP_API_URL: 'localhost', APP_API_PORT: '8001' })
  expect(local.getUri({ url: '/healthz' })).toBe('/api/healthz')
  const configured = await api()
  expect(configured.getUri({ url: '/healthz' })).toBe('/api/healthz')
})

it('uses the API’s field casing for a nested roster batch and restores the shape the UI expects', async () => {
  const client = await api()
  const response = await client.post('/ministry-rosters/4/quick-assignments', {
    assignments: [{ serviceSeriesId: 12, serviceOriginalDate: '2026-12-27', groupId: 8, personId: null }],
  }, {
    adapter: async (config) => {
      expect(JSON.parse(config.data)).toEqual({
        assignments: [{ service_series_id: 12, service_original_date: '2026-12-27', group_id: 8, person_id: null }],
      })
      return {
        data: [{ assignee_name: 'Team A', service_original_date: '2026-12-27', group_id: 8, state: 'draft' }],
        status: 201, statusText: 'Created', headers: {}, config,
      }
    },
  })
  expect(response.data).toEqual([{ assigneeName: 'Team A', serviceOriginalDate: '2026-12-27', groupId: 8, state: 'draft' }])
})
