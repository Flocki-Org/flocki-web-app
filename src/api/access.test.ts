// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { accessLinkParams, accountStatus, buildAccessLink, groupedPermissions, type Account } from './access'

describe('user access UI', () => {
  it('keeps a copyable invite token in the fragment, not the path or search', () => {
    const url = new URL(buildAccessLink('demo+token:1', 'https://church.example/settings/../'))
    expect(url.pathname).toBe('/accept-invite')
    expect(url.search).toBe('')
    expect(accessLinkParams(url.hash)).toEqual({ token: 'demo+token:1', reset: false })
  })
  it('keeps the reset context and supports installations below a base path', () => {
    const url = new URL(buildAccessLink('reset-token', 'https://church.example/flocki/', true))
    expect(url.pathname).toBe('/flocki/accept-invite')
    expect(accessLinkParams(url.hash)).toEqual({ token: 'reset-token', reset: true })
  })
  it('shows an invite instead of presenting an unaccepted account as active', () => {
    const account: Account = { id: 1, personId: 9, email: 'test@example.com', enabled: true, pendingInvite: { id: 2, expiresAt: '2030-01-02' } }
    expect(accountStatus(account)).toBe('Invited')
    expect(accountStatus({ ...account, pendingInvite: null })).toBe('Active')
    expect(accountStatus({ ...account, pendingInvite: null, enabled: false })).toBe('Disabled')
    expect(accountStatus({ ...account, pendingInvite: null, enabled: false, setupRequired: true })).toBe('Not invited')
    expect(accountStatus({ ...account, pendingInvite: { id: 2, expiresAt: '2000-01-01T00:00:00Z' } })).toBe('Invite expired')
  })
  it('groups separate view, edit and delete entries without changing catalogue scopes', () => {
    const list = groupedPermissions([
      { key: 'services.view', entity: 'services', action: 'view', label: 'View services', scopes: ['global', 'assigned'] },
      { key: 'services.edit', entity: 'services', action: 'edit', label: 'Edit services', scopes: ['global'] },
      { key: 'people.delete', entity: 'people', action: 'delete', label: 'Delete people', scopes: ['global'] },
    ])
    expect(list.map(([entity]) => entity)).toEqual(['people', 'services'])
    expect(list[1]?.[1][0]?.scopes).toEqual(['global', 'assigned'])
  })
})
