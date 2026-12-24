import { describe, expect, it } from 'vitest'
import { legacyWebRedirect, tenantApiBaseUrl } from './tenantRouting'

function site(url: string) {
  return new URL(url)
}

describe('tenant routing', () => {
  it('routes tenant API calls through the same hostname, not Render', () => {
    expect(tenantApiBaseUrl(site('https://citychurch.flocki.cloud/login'))).toBe('https://citychurch.flocki.cloud/api')
    expect(tenantApiBaseUrl(site('https://example-church.flocki.cloud/people'))).toBe('https://example-church.flocki.cloud/api')
    for (const url of ['https://admin.flocki.cloud', 'https://slack.flocki.cloud', 'https://flocki.cloud',
      'https://citychurch.flocki.cloud.evil.test', 'https://flocki-admin.onrender.com', 'http://localhost:3000']) {
      expect(tenantApiBaseUrl(site(url))).toBeNull()
    }
  })

  it('redirects the old Render login before app bootstrap', () => {
    expect(legacyWebRedirect(site('https://flocki-admin.onrender.com/login'))).toBe('https://citychurch.flocki.cloud/login')
    expect(legacyWebRedirect(site('https://citychurch.flocki.cloud/login'))).toBeNull()
    expect(legacyWebRedirect(site('http://localhost:3000/login'))).toBeNull()
  })

  it('preserves the registered Slack OAuth callback and public reply query', () => {
    expect(legacyWebRedirect(site('https://flocki-admin.onrender.com/settings/integrations/slack?code=synthetic&state=demo#section')))
      .toBe('https://citychurch.flocki.cloud/settings/integrations/slack?code=synthetic&state=demo#section')
    expect(legacyWebRedirect(site('https://flocki-admin.onrender.com/roster-reply?token=synthetic')))
      .toBe('https://citychurch.flocki.cloud/roster-reply?token=synthetic')
  })

  it('does not turn double-slash paths into external redirects', () => {
    const redirect = legacyWebRedirect(site('https://flocki-admin.onrender.com//evil.test/path'))
    expect(new URL(redirect!).hostname).toBe('citychurch.flocki.cloud')
  })
})
