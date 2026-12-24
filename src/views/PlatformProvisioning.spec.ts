import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PlatformProvisioning from './PlatformProvisioning.vue'

const secret = 'fixture-operator-' + 'x'.repeat(40)
const token = 'fixture-setup-token-' + 'y'.repeat(32)
const response = { slug: 'midrandchapel', admin_email: 'admin@example.org',
  setup_url: 'https://midrandchapel.flocki.cloud/', token, expires_in_hours: 24, created: false }

const fetchMock = vi.fn()
const copy = vi.fn()
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('navigator', { clipboard: { writeText: copy } })
  fetchMock.mockReset()
  copy.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

async function fill(wrapper: ReturnType<typeof mount>, slug = 'midrandchapel') {
  await wrapper.get('#tenant-slug').setValue(slug)
  await wrapper.get('#tenant-email').setValue('admin@example.org')
  await wrapper.get('#operator-key').setValue(secret)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('Platform provisioning', () => {
  it('issues a token with operator authentication and copies only setup details', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => response })
    copy.mockResolvedValue(undefined)
    const wrapper = mount(PlatformProvisioning)
    await fill(wrapper)
    const [url, options] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/platform/provisioning/tokens')
    expect(options.headers.Authorization).toBe('Bearer ' + secret)
    expect(options.credentials).toBe('omit')
    expect(options.cache).toBe('no-store')
    expect(JSON.parse(options.body)).toEqual({ slug: 'midrandchapel', admin_email: 'admin@example.org' })
    expect((wrapper.get('#operator-key').element as HTMLInputElement).value).toBe('')
    const output = (wrapper.get('#setup-output').element as HTMLTextAreaElement).value
    expect(output).toContain(response.setup_url)
    expect(output).toContain(response.admin_email)
    expect(output).toContain(token)
    expect(output).not.toContain(secret)
    await wrapper.findAll('button').find(b => b.text() === 'Copy setup details')!.trigger('click')
    await flushPromises()
    expect(copy).toHaveBeenCalledWith(output)
    expect(wrapper.text()).toContain('Copied!')
    await wrapper.findAll('button').find(b => b.text() === 'Clear displayed token')!.trigger('click')
    expect(wrapper.find('#setup-output').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not send requests for a reserved subdomain', async () => {
    const wrapper = mount(PlatformProvisioning)
    await fill(wrapper, 'slack')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('lowercase subdomain')
    wrapper.unmount()
  })

  it('does not render a token when authorization fails', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403 })
    const wrapper = mount(PlatformProvisioning)
    await fill(wrapper)
    expect(wrapper.get('[role="alert"]').text()).toContain('operator key was not accepted')
    expect(wrapper.find('#setup-output').exists()).toBe(false)
    expect((wrapper.get('#operator-key').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('rejects a response targeting a different church', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...response, setup_url: 'https://other.flocki.cloud/' }) })
    const wrapper = mount(PlatformProvisioning)
    await fill(wrapper)
    expect(wrapper.find('#setup-output').exists()).toBe(false)
    expect(wrapper.get('[role="alert"]').text()).toContain('could not generate')
    wrapper.unmount()
  })
})
