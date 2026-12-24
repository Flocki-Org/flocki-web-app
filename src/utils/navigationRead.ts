// Only safe, read-only navigation requests are retried. Bounded recovery
// handles a temporary overloaded or waking API without polling indefinitely.
export function navigationDenied(error: unknown) {
  const status = (error as { response?: { status?: number } })?.response?.status
  return status === 401 || status === 403 || status === 404
}

export async function navigationRead<T>(read: () => Promise<T>, current: () => boolean): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await read() }
    catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status
      if (!current() || attempt >= 2 || (status !== undefined && ![408, 429, 500, 502, 503, 504].includes(status))) throw error
      await new Promise(resolve => setTimeout(resolve, [1000, 3000][attempt]))
      if (!current()) throw error
    }
  }
}
