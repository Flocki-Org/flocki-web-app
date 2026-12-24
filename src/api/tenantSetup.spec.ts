import { afterEach, expect, it, vi } from 'vitest'
import {
  clearSetupSession,
  completeTenantSetup,
  exchangeProvisioningToken,
  uploadSetupLogo,
} from './tenantSetup'

afterEach(() => {
  clearSetupSession()
  vi.unstubAllGlobals()
})

it('stores the setup session and sends it with the intended email on later setup calls', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({
      setup_session: 'setup-session-token',
      email: 'admin@example.org',
      expires_at: '2026-12-24T08:30:00+00:00',
    }), { status: 200, headers: { 'content-type': 'application/json' } }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: 42 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'active' }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(exchangeProvisioningToken('provisioning-token-value', 'admin@example.org')).resolves.toEqual({
    email: 'admin@example.org',
    expiresAt: '2026-12-24T08:30:00+00:00',
  })

  const file = new File(['logo'], 'logo.png', { type: 'image/png' })
  await expect(uploadSetupLogo(file, 'admin@example.org')).resolves.toBe(42)
  const logoCall = fetchMock.mock.calls[1]
  expect(logoCall[0]).toBe('/api/tenant/setup/logo')
  expect(logoCall[1].headers.get('Authorization')).toBe('Bearer setup-session-token')
  expect(logoCall[1].headers.get('X-Flocki-Setup-Session')).toBe('setup-session-token')
  expect(logoCall[1].body).toBeInstanceOf(FormData)
  expect(logoCall[1].body.get('email')).toBe('admin@example.org')
  expect(logoCall[1].body.get('file')).toBe(file)

  await completeTenantSetup({
    admin: {
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'admin@example.org',
      mobileNumber: '+27721234567',
      password: 'at-least-12-chars',
    },
    church: {
      name: 'Midrand Chapel',
      website: null,
      email: null,
      phone: null,
      description: null,
      logoImageId: 42,
      address: null,
    },
    ministries: [{ ministryKey: 'worship', name: 'Worship' }],
  })
  const completeCall = fetchMock.mock.calls[2]
  expect(completeCall[0]).toBe('/api/tenant/setup/complete')
  expect(completeCall[1].headers.get('Authorization')).toBe('Bearer setup-session-token')
  expect(JSON.parse(completeCall[1].body)).toEqual({
    admin: {
      first_name: 'Ada',
      last_name: 'Admin',
      email: 'admin@example.org',
      mobile_number: '+27721234567',
      password: 'at-least-12-chars',
    },
    church: {
      name: 'Midrand Chapel',
      website: null,
      email: null,
      phone: null,
      description: null,
      logo_image_id: 42,
      address: null,
    },
    ministries: [{ ministry_key: 'worship', name: 'Worship' }],
  })
})

it('refuses logo upload when exchange did not return a setup session', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    email: 'admin@example.org',
    expires_at: '2026-12-24T08:30:00+00:00',
  }), { status: 200, headers: { 'content-type': 'application/json' } })))
  await expect(exchangeProvisioningToken('provisioning-token-value', 'admin@example.org'))
    .rejects.toThrow('This setup token could not be used.')
  await expect(uploadSetupLogo(new File(['logo'], 'logo.png', { type: 'image/png' }), 'admin@example.org'))
    .rejects.toThrow('The setup session has expired. Enter the provisioning token again.')
})
