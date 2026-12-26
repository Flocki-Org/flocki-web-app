import { expect, it } from 'vitest'
import { scrubError, scrubSpan } from './monitoring'

it('strips tenant data and preserves error classification and asset frames', () => {
  const event = scrubError({
    type: undefined,
    request: { url: 'https://tenant.flocki.cloud/people/42?token=private' },
    user: { email: 'private@example.test' },
    breadcrumbs: [{ message: 'private' }],
    exception: { values: [{
      type: 'TypeError', value: 'private',
      stacktrace: { frames: [{
        filename: 'https://tenant.flocki.cloud/assets/app.js?token=private',
        lineno: 13, vars: { secret: 'private' },
      }] },
    }] },
  })
  expect(JSON.stringify(event)).not.toContain('private')
  expect(JSON.stringify(event)).not.toContain('tenant.flocki.cloud')
  expect(event?.exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename).toBe('https://flocki.cloud/assets/app.js')
})

it('strips raw span URLs, request bodies and identifiers', () => {
  const span = scrubSpan({
    name: '/people/42', trace_id: '1', span_id: '2', status: 'ok', start_timestamp: 0,
    is_segment: true, attributes: {
      'sentry.op': 'navigation', 'url.full': 'private', 'http.response.status_code': 200,
    },
  })
  expect(span.name).toBe('navigation')
  expect(span.attributes).toEqual({ 'sentry.op': 'navigation', 'http.response.status_code': 200 })
})
