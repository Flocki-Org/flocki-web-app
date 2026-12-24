import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PlatformProvisioning from './PlatformProvisioning.vue'

const secret = 'fixture-operator-' + 'x'.repeat(40)
const token = 'fixture-setup-token-' + 'y'.repeat(32)
const response = { slug: 'midrandchapel', admin_email: 'admin@example.org',
  setup_url: 'https://midrandchapel.flocki.cloud/', token, expires_in_hours: 24, created: false, is_demo: false, tenant_id: '11111111-1111-4111-8111-111111111111' }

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
    expect(JSON.parse(options.body)).toEqual({ slug: 'midrandchapel', admin_email: 'admin@example.org', is_demo: false })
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

async function inspectDemo(wrapper: ReturnType<typeof mount>, demo = true, status = 'active') {
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({slug: 'midrandchapel', tenant_id: response.tenant_id, is_demo: demo, status}) })
  await wrapper.findAll('button').find(b => b.text() === 'Manage demo workspace')!.trigger('click')
  await wrapper.get('#manage-slug').setValue('midrandchapel')
  await wrapper.get('#inspect-key').setValue(secret)
  await wrapper.get('#inspect-demo').trigger('submit')
  await flushPromises()
}

it('provisions demo only when explicitly selected', async () => {
  fetchMock.mockResolvedValue({ok: true, json: async () => ({...response, is_demo: true})})
  const wrapper = mount(PlatformProvisioning)
  await wrapper.get('#load-demo-data').setValue(true)
  await fill(wrapper)
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({is_demo:true})
  expect((wrapper.get('#setup-output').element as HTMLTextAreaElement).value).toContain('demo workspace')
  wrapper.unmount()
})

it('refuses rotation of a real workspace', async () => {
  const wrapper = mount(PlatformProvisioning)
  await inspectDemo(wrapper, false)
  expect(wrapper.find('#rotate-demo').exists()).toBe(false)
  expect(wrapper.text()).toContain('not eligible')
  wrapper.unmount()
})

it.each([true, false])('requires typed confirmation, new key and explicit mode before rotation (%s)', async keepDemo => {
  const wrapper = mount(PlatformProvisioning)
  await inspectDemo(wrapper)
  expect((wrapper.get('#inspect-key').element as HTMLInputElement).value).toBe('')
  expect(wrapper.get('#rotate-demo button[type="submit"]').attributes('disabled')).toBeDefined()
  await wrapper.findAll('#rotate-demo input[type="radio"]')[keepDemo ? 0 : 1]!.setValue(true)
  await wrapper.get('#rotate-email').setValue('admin@example.org')
  await wrapper.get('#rotate-key').setValue(secret)
  await wrapper.get('#confirm-slug').setValue('wrong')
  await wrapper.get('#rotate-demo').trigger('submit')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await wrapper.get('#confirm-slug').setValue('midrandchapel')
  fetchMock.mockResolvedValueOnce({ok: true, json: async () => ({...response, is_demo: keepDemo, cleanup_state: 'complete', tenant_id: '22222222-2222-4222-8222-222222222222'})})
  await wrapper.get('#rotate-demo').trigger('submit')
  await flushPromises()
  expect(fetchMock.mock.calls[1]![0]).toBe('/api/platform/demo/rotate')
  expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({slug:'midrandchapel',expected_tenant_id:response.tenant_id,admin_email:'admin@example.org',confirmation:'midrandchapel',keep_demo:keepDemo})
  expect((wrapper.get('#setup-output').element as HTMLTextAreaElement).value).not.toContain(secret)
  expect(wrapper.find('#rotate-demo').exists()).toBe(false)
  wrapper.unmount()
})

it('requires fresh inspection after rotation conflict and allows suspended demo retry', async () => {
  const wrapper = mount(PlatformProvisioning)
  await inspectDemo(wrapper, true, 'suspended')
  expect(wrapper.text()).toContain('cleanup is pending')
  await wrapper.findAll('#rotate-demo input[type="radio"]')[0]!.setValue(true)
  await wrapper.get('#rotate-email').setValue('admin@example.org')
  await wrapper.get('#rotate-key').setValue(secret)
  await wrapper.get('#confirm-slug').setValue('midrandchapel')
  fetchMock.mockResolvedValueOnce({ok: false,status:409})
  await wrapper.get('#rotate-demo').trigger('submit')
  await flushPromises()
  expect(wrapper.find('#rotate-demo').exists()).toBe(false)
  expect(wrapper.text()).toContain('Inspect it again')
  expect(wrapper.find('#setup-output').exists()).toBe(false)
  wrapper.unmount()
})

it('invalidates inspected identity when the subdomain changes', async () => {
  const wrapper = mount(PlatformProvisioning)
  await inspectDemo(wrapper)
  await wrapper.get('#manage-slug').setValue('otherchurch')
  expect(wrapper.find('#rotate-demo').exists()).toBe(false)
  wrapper.unmount()
})

it.each([{cleanup_pending:true,cleanup_state:'complete',tenant_id:'22222222-2222-4222-8222-222222222222'}, {cleanup_state:'complete',tenant_id:response.tenant_id}, {tenant_id:'22222222-2222-4222-8222-222222222222'}])('does not display a fresh invitation when completion or identity rotation is unconfirmed', async incomplete => {
  const wrapper = mount(PlatformProvisioning)
  await inspectDemo(wrapper)
  await wrapper.findAll('#rotate-demo input[type="radio"]')[0]!.setValue(true)
  await wrapper.get('#rotate-email').setValue('admin@example.org')
  await wrapper.get('#rotate-key').setValue(secret)
  await wrapper.get('#confirm-slug').setValue('midrandchapel')
  fetchMock.mockResolvedValueOnce({ok: true, json: async () => ({...response, is_demo: true, ...incomplete})})
  await wrapper.get('#rotate-demo').trigger('submit')
  await flushPromises()
  expect(wrapper.find('#setup-output').exists()).toBe(false)
  expect(wrapper.text()).toContain('could not be confirmed')
  wrapper.unmount()
})
