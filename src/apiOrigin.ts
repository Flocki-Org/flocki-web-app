export function resolveApiBaseUrl() {
  const runtime = window._env_

  if (runtime?.APP_API_URL && runtime.APP_API_PROTOCOL) {
    const port = runtime.APP_API_PORT?.trim()
    return `${runtime.APP_API_PROTOCOL}://${runtime.APP_API_URL}${port ? `:${port}` : ''}`
  }

  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL
  }

  if (import.meta.env.DEV) {
    return 'http://localhost:8001'
  }

  return 'https://flocki-api.onrender.com'
}
