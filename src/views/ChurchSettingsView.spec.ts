import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { canOpenRoute, setAccessIdentity, type AccessIdentity } from '@/accessSession'
import { churchLogo } from '@/churchLogo'
import ChurchSettingsView from './ChurchSettingsView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/axios', () => ({ axios: api }))
vi.mock('@/imageUtils', () => ({ getFullImageUrl: (path: string) => path }))
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))
const current = {
  id: 1,
  name: 'CityChurch',
  description: 'Welcome',
  website: null,
  phone: null,
  email: 'hello@example.org',
  logoImage: { id: 7 },
  address: { id: 8, city: 'Johannesburg', country: 'South Africa' },
}
function grants(...keys: string[]) {
  setAccessIdentity({
    user: { id: 1 },
    grants: keys.map((permission) => ({ permission, scope: 'global' })),
  } as AccessIdentity)
}
async function open() {
  const wrapper = mount(ChurchSettingsView, { global: { provide: { axios: api } } })
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockResolvedValue({ data: current })
  api.put.mockResolvedValue({ data: current })
  grants('church.view', 'church.edit', 'media.create', 'addresses.view', 'addresses.create')
})
it('gates navigation on church view and prevents a read-only save', async () => {
  grants('church.edit')
  expect(canOpenRoute('church-settings')).toBe(false)
  grants('church.view')
  expect(canOpenRoute('church-settings')).toBe(true)
  const page = await open()
  expect(page.find('button[type=submit]').exists()).toBe(false)
  expect(page.text()).toContain('Johannesburg')
  await page.get('form').trigger('submit')
  expect(api.put).not.toHaveBeenCalled()
  page.unmount()
})
it('preserves existing relationships and other details when clearing an optional field', async () => {
  const page = await open()
  await page.get('[name=email]').setValue('')
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
  expect(api.put).toHaveBeenCalledWith('/church', {
    name: 'CityChurch',
    description: 'Welcome',
    email: null,
    website: null,
    phone: null,
  })
  page.unmount()
})
it('links an existing matching church address without overwriting a shared record', async () => {
  const page = await open()
  api.post.mockResolvedValue({ status: 409, data: { id: 14 } })
  await page
    .getComponent({ name: 'AddressEntry' })
    .vm.$emit('update:modelValue', { city: 'Durban', country: 'South Africa' })
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(
    '/addresses',
    expect.objectContaining({ type: 'church', city: 'Durban' }),
    expect.anything(),
  )
  expect(api.put).toHaveBeenCalledWith('/church', expect.objectContaining({ addressId: 14 }))
  page.unmount()
})
it('reuses an uploaded image when retrying a failed update and refreshes the logo only on success', async () => {
  const page = await open()
  URL.createObjectURL = vi.fn(() => 'blob:preview')
  URL.revokeObjectURL = vi.fn()
  const input = page.get('input[type=file]')
  Object.defineProperty(input.element, 'files', {
    value: [new File(['logo'], 'logo.png', { type: 'image/png' })],
  })
  await input.trigger('change')
  expect(api.post).not.toHaveBeenCalled()
  api.post.mockResolvedValue({ data: { id: 19 } })
  api.put
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ data: { ...current, logoImage: { id: 19 } } })
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(page.get('[role=alert]').text()).toContain('retry')
  expect(churchLogo.value).not.toContain('image=19')
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith('/image', expect.any(FormData))
  expect(api.put).toHaveBeenCalledWith('/church', expect.objectContaining({ logoImageId: 19 }))
  expect(churchLogo.value).toContain('image=19')
  page.unmount()
})
