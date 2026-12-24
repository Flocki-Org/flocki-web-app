import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import LoginView from './LoginView.vue'

const cookieSessionAvailable = vi.hoisted(() => vi.fn())
vi.mock('@/browserSession', () => ({
  browserLoginUrl: 'http://localhost:3000/api/browser-auth/login',
  cookieSessionAvailable,
}))
vi.mock('@websanova/vue-auth', () => ({ useAuth: () => ({ login: vi.fn() }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ redirectedFrom: undefined }) }))
vi.mock('@/churchLogo', () => ({ churchLogo: { value: '/logo.png' } }))

afterEach(() => {
  vi.restoreAllMocks()
})

async function openLogin() {
  const view = mount(LoginView, {
    global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
  })
  await flushPromises()
  return view
}

it('shows Keep me signed in when the cookie session route is available', async () => {
  cookieSessionAvailable.mockResolvedValue(true)
  const view = await openLogin()
  expect(view.get('#trusted-device-label').text()).toBe('Keep me signed in')
  expect(view.text()).not.toContain('Keep me signed in for 14 days')
})

it('hides Keep me signed in when the cookie session route is unavailable', async () => {
  cookieSessionAvailable.mockResolvedValue(false)
  const view = await openLogin()
  expect(view.find('#trusted-device-label').exists()).toBe(false)
  expect(view.text()).not.toContain('Keep me signed in')
})
