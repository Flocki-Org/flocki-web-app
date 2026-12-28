import { tr } from '@/i18n'
import { apiUrl } from '@/apiOrigin'

export type SetupAdmin = {
  firstName: string
  lastName: string
  email: string
  mobileNumber: string
  password: string
}

export type SetupChurch = {
  defaultLocale?: string
  name: string
  website: string | null
  email: string | null
  phone: string | null
  description: string | null
  logoImageId: number | null
  address: {
    type: string
    building: string
    unit: string
    streetNumber: string
    street: string
    suburb: string
    city: string
    province: string
    country: string
    postalCode: string
    latitude: number | null
    longitude: number | null
  } | null
}

export type SetupMinistry = {
  ministryKey: string
  name: string
  customTypeLabel?: string
}

export type SetupExchange = {
  email: string
  expiresAt: string | null
}

let setupSession: string | null = null
let intendedEmail: string | null = null

function snake(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(snake)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
        snake(nested),
      ]),
    )
  }
  return value
}

function requireSetupSession() {
  if (!setupSession || !intendedEmail) {
    throw new Error(tr('The setup session has expired. Enter the provisioning token again.'))
  }
  return { session: setupSession, email: intendedEmail }
}

function headers(extra?: HeadersInit) {
  const { session } = requireSetupSession()
  const result = new Headers(extra)
  result.set('Authorization', `Bearer ${session}`)
  result.set('X-Flocki-Setup-Session', session)
  return result
}

async function readError(response: Response, fallback: string) {
  try {
    const data = (await response.json()) as { detail?: unknown }
    if (typeof data.detail === 'string') return data.detail
  } catch {
    /* keep fallback */
  }
  return fallback
}

export function clearSetupSession() {
  setupSession = null
  intendedEmail = null
}

export function currentSetupEmail() {
  return intendedEmail
}

export async function exchangeProvisioningToken(token: string, email: string): Promise<SetupExchange> {
  clearSetupSession()
  const response = await fetch(apiUrl('/tenant/setup/exchange'), {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, email }),
  })
  if (!response.ok) throw new Error(await readError(response, 'This setup token could not be used.'))
  const data = (await response.json()) as Record<string, unknown>
  const session = typeof data.setup_session === 'string' ? data.setup_session : typeof data.setupSession === 'string' ? data.setupSession : ''
  const intended = typeof data.email === 'string' ? data.email : email
  const expiresAt = typeof data.expires_at === 'string' ? data.expires_at : typeof data.expiresAt === 'string' ? data.expiresAt : null
  if (!session) throw new Error(tr('This setup token could not be used.'))
  setupSession = session
  intendedEmail = intended
  return { email: intended, expiresAt }
}

export async function uploadSetupLogo(file: File, email = intendedEmail) {
  const session = requireSetupSession()
  const body = new FormData()
  body.append('file', file)
  body.append('email', (email || session.email).trim())
  const response = await fetch(apiUrl('/tenant/setup/logo'), {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: headers(),
    body,
  })
  if (!response.ok) throw new Error(await readError(response, 'The church logo could not be uploaded.'))
  const data = (await response.json()) as { id?: unknown }
  if (typeof data.id !== 'number') throw new Error(tr('The church logo could not be uploaded.'))
  return data.id
}

export async function completeTenantSetup(payload: {
  admin: SetupAdmin
  church: SetupChurch
  ministries: SetupMinistry[]
}) {
  const response = await fetch(apiUrl('/tenant/setup/complete'), {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(snake(payload)),
  })
  if (!response.ok) throw new Error(await readError(response, 'Church setup could not be finished.'))
  clearSetupSession()
}
