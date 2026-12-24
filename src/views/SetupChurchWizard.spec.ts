import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import SetupChurchWizard from './SetupChurchWizard.vue'

const exchangeProvisioningToken = vi.hoisted(() => vi.fn())
const uploadSetupLogo = vi.hoisted(() => vi.fn())
const completeTenantSetup = vi.hoisted(() => vi.fn())

vi.mock('@/api/tenantSetup', () => ({
  exchangeProvisioningToken,
  uploadSetupLogo,
  completeTenantSetup,
}))

afterEach(() => {
  exchangeProvisioningToken.mockReset()
  uploadSetupLogo.mockReset()
  completeTenantSetup.mockReset()
  vi.unstubAllGlobals()
})

it('requires a provisioning token before collecting church setup details', async () => {
  const view = mount(SetupChurchWizard, { props: { tenant: { slug: 'midrandchapel', status: 'pending_setup', name: 'midrandchapel' } } })
  expect(view.text()).toContain('Provisioning')
  expect(view.find('#church-name').exists()).toBe(false)
  exchangeProvisioningToken.mockResolvedValue({ email: 'admin@midrandchapel.example', expiresAt: null })
  await view.get('#setup-email').setValue('admin@midrandchapel.example')
  await view.get('#setup-token').setValue('one-time-token')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(exchangeProvisioningToken).toHaveBeenCalledWith('one-time-token', 'admin@midrandchapel.example')
  expect(view.get('#admin-email').element).toHaveProperty('value', 'admin@midrandchapel.example')
  expect(view.find('#church-name').exists()).toBe(true)
})

it('sends the admin to the church login page after setup and does not open the dashboard', async () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { assign })
  exchangeProvisioningToken.mockResolvedValue({ email: 'admin@midrandchapel.example', expiresAt: null })
  completeTenantSetup.mockResolvedValue(undefined)
  uploadSetupLogo.mockResolvedValue(42)
  const view = mount(SetupChurchWizard, { props: { tenant: { slug: 'midrandchapel', status: 'pending_setup', name: 'Midrand Chapel' } } })
  await view.get('#setup-email').setValue('admin@midrandchapel.example')
  await view.get('#setup-token').setValue('one-time-token')
  await view.get('form').trigger('submit')
  await flushPromises()
  await view.get('#admin-first-name').setValue('Ada')
  await view.get('#admin-last-name').setValue('Admin')
  await view.get('#admin-mobile').setValue('0820000000')
  await view.get('#admin-password').setValue('long-enough-password')
  await view.get('#admin-password-confirm').setValue('long-enough-password')
  await view.get('#church-name').setValue('Midrand Chapel')
  const logo = new File(['logo'], 'logo.png', { type: 'image/png' })
  Object.defineProperty(view.get('#church-logo').element, 'files', { value: [logo] })
  await view.get('#church-logo').trigger('change')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(uploadSetupLogo).toHaveBeenCalledWith(logo, 'admin@midrandchapel.example')
  expect(completeTenantSetup).toHaveBeenCalledWith(expect.objectContaining({
    admin: expect.objectContaining({ email: 'admin@midrandchapel.example', firstName: 'Ada' }),
    church: expect.objectContaining({ name: 'Midrand Chapel', logoImageId: 42 }),
    ministries: [expect.objectContaining({ ministryKey: 'bible-study' })],
  }))
  expect(assign).toHaveBeenCalledWith('/login')
})
