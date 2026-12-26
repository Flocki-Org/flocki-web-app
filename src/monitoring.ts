import * as Sentry from '@sentry/vue'
import type { App } from 'vue'

const SAFE_SPAN_ATTRIBUTES = new Set([
  'sentry.op', 'sentry.origin', 'sentry.kind', 'sentry.sample_rate',
  'sentry.segment.name.source', 'sentry.sdk.name', 'sentry.sdk.version',
  'sentry.environment', 'sentry.release', 'http.request.method',
  'http.response.status_code', 'http.status_code',
])

// Keep asset locations for symbolication without disclosing tenant hosts,
// signed links, query strings or addresses.
function assetLocation(value?: string): string | undefined {
  if (!value) return value
  try {
    const url = new URL(value, 'https://flocki.cloud')
    if (/^\/(assets|src|node_modules)\//.test(url.pathname)) {
      return 'https://flocki.cloud' + url.pathname
    }
  } catch { /* Relative/non-URL frames can be redacted safely. */ }
  return 'app:///redacted'
}

export function scrubError(event: Sentry.ErrorEvent): Sentry.ErrorEvent | null {
  delete event.user
  delete event.request
  delete event.extra
  delete event.breadcrumbs
  delete event.tags
  delete event.message
  delete event.transaction
  delete event.logentry
  const trace = event.contexts?.trace
  event.contexts = trace ? {
    trace: {
      trace_id: trace.trace_id, span_id: trace.span_id, parent_span_id: trace.parent_span_id,
      op: trace.op, status: trace.status, origin: trace.origin,
    },
  } : {}
  for (const exception of event.exception?.values ?? []) {
    exception.value = 'Exception details redacted'
    for (const frame of exception.stacktrace?.frames ?? []) {
      frame.filename = assetLocation(frame.filename)
      frame.abs_path = assetLocation(frame.abs_path)
      delete frame.vars
    }
  }
  for (const image of event.debug_meta?.images ?? []) {
    if ('code_file' in image && typeof image.code_file === 'string') {
      image.code_file = assetLocation(image.code_file)!
    }
  }
  return event.exception?.values?.length ? event : null
}

type StreamedSpan = Parameters<NonNullable<NonNullable<Parameters<typeof Sentry.init>[0]>["beforeSendSpan"]>>[0]

export function scrubSpan(span: StreamedSpan): StreamedSpan {
  const op = span.attributes['sentry.op']
  // Raw URLs and navigation names can contain tenant-specific identifiers.
  // Retain timing, operation, status, and distributed trace IDs.
  span.name = typeof op === 'string' ? op : 'operation'
  span.attributes = Object.fromEntries(
    Object.entries(span.attributes).filter(([key]) => SAFE_SPAN_ATTRIBUTES.has(key)),
  )
  delete span.links
  return span
}

let enabled = false

export function initMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim()
  if (!dsn || enabled) return
  const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT || (import.meta.env.DEV ? 'development' : 'production')
  Sentry.init({
    dsn,
    environment,
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
    // Init before tenant bootstrap or any dynamically imported Vue app.
    integrations: defaults => [
      ...defaults.filter(integration => integration.name !== 'Vue' && integration.name !== 'Breadcrumbs'),
      Sentry.browserTracingIntegration(),
    ],
    tracesSampleRate: environment === 'development' ? 1.0 : 0.1,
    tracePropagationTargets: [/^\/api(?:\/|$)/, new RegExp('^' + window.location.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/api(?:/|$)')],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    } satisfies Sentry.ExhaustiveDataCollection,
    beforeSend: scrubError,
    beforeSendSpan: scrubSpan,
    beforeBreadcrumb: () => null,
    beforeSendLog: () => null,
    beforeSendMetric: () => null,
  })
  enabled = true
}

/** Attach Vue's error handler before mounting each independent entry point. */
export function monitorVueApp<T extends App>(app: T): T {
  if (enabled) Sentry.attachErrorHandler(app, { attachProps: false })
  return app
}
