import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import SetupChurchWizard from './SetupChurchWizard.vue'

const exchangeProvisioningToken = vi.hoisted(() => vi.fn())
const uploadSetupLogo = vi.hoisted(() => vi.fn())
const completeTenantSetup = vi.hoisted(() => vi.fn())
const clearSetupSession = vi.hoisted(() => vi.fn())

vi.mock('@/api/tenantSetup', () => ({
  exchangeProvisioningToken,
  uploadSetupLogo,
  completeTenantSetup,
  clearSetupSession,
}))

type View = ReturnType<typeof mount>
const tenant = { slug: 'midrandchapel', status: 'pending_setup' as const, name: 'Midrand Chapel' }
const adminEmail = 'admin@midrandchapel.example'
const password = 'long-enough-password'

afterEach(() => {
  exchangeProvisioningToken.mockReset()
  uploadSetupLogo.mockReset()
  completeTenantSetup.mockReset()
  clearSetupSession.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function render() {
  return mount(SetupChurchWizard, { props: { tenant } })
}

async function next(view: View) {
  await view.get('form').trigger('submit')
  await flushPromises()
}

async function invite(view: View, expiresAt: string | null = null) {
  exchangeProvisioningToken.mockResolvedValue({ email: adminEmail, expiresAt })
  await view.get('#setup-email').setValue(adminEmail)
  await view.get('#setup-token').setValue('one-time-token')
  await next(view)
}

async function adminDetails(view: View) {
  await view.get('#admin-first-name').setValue('Ada')
  await view.get('#admin-last-name').setValue('Admin')
  await view.get('#admin-mobile').setValue('0820000000')
  await view.get('#admin-password').setValue(password)
  await view.get('#admin-password-confirm').setValue(password)
}

it('requires a verified invitation before collecting administrator and church details', async () => {
  const view = render()
  expect(view.get('h1').text()).toBe('Verify your invitation')
  expect(view.find('#church-name').exists()).toBe(false)
  expect(view.find('#admin-email').exists()).toBe(false)
  await invite(view)
  expect(exchangeProvisioningToken).toHaveBeenCalledWith('one-time-token', adminEmail)
  expect(view.get('#admin-email').element).toHaveProperty('value', adminEmail)
  expect(view.get('#admin-email').element).toHaveProperty('readOnly', true)
  expect(view.get('h1').text()).toBe('Create your administrator account')
  expect(view.find('#church-name').exists()).toBe(false)
  expect(view.get('[aria-current="step"]').text()).toContain('Administrator')
  expect(view.findAll('.setup-step')).toHaveLength(5)
  expect(view.findAll('.setup-step-current')).toHaveLength(1)
  expect(view.findAll('.setup-step-done')).toHaveLength(1)
  view.unmount()
})

it('does not advance on administrator or church validation errors', async () => {
  const view = render()
  await invite(view)
  await next(view)
  expect(view.get('[role="alert"]').text()).toContain('name and mobile')
  await adminDetails(view)
  await view.get('#admin-password-confirm').setValue('incorrect-confirmation')
  await next(view)
  expect(view.get('[role="alert"]').text()).toContain('don’t match')
  await view.get('#admin-password-confirm').setValue(password)
  await next(view)
  expect(view.get('h1').text()).toBe('Tell us about your church')
  await next(view)
  expect(view.get('[role="alert"]').text()).toContain('church name')
  expect(completeTenantSetup).not.toHaveBeenCalled()
  view.unmount()
})

it('preserves entered details on back, validates custom ministry and shows a password-free review', async () => {
  const view = render()
  await invite(view)
  await adminDetails(view)
  await next(view)
  await view.get('#church-name').setValue('Midrand Chapel')
  await view.get('#church-email').setValue('info@midrandchapel.example')
  await next(view)
  expect(view.get('h1').text()).toBe('Choose your ministries')
  await view.get('input[value="custom"]').setValue(true)
  await next(view)
  expect(view.get('[role="alert"]').text()).toContain('custom ministry type')
  await view.get('#custom-type-label').setValue('Media')
  await view.get('#custom-ministry-name').setValue('Media team')
  await view.findAll('button').find(b => b.text() === 'Back')!.trigger('click')
  expect(view.get('#church-name').element).toHaveProperty('value', 'Midrand Chapel')
  expect(view.get('#church-email').element).toHaveProperty('value', 'info@midrandchapel.example')
  await next(view)
  expect(view.get('#custom-ministry-name').element).toHaveProperty('value', 'Media team')
  await next(view)
  expect(view.get('h1').text()).toBe('Ready to get started?')
  expect(view.text()).toContain('Ada Admin')
  expect(view.text()).toContain('Media team')
  expect(view.text()).not.toContain(password)
  expect(view.find('#admin-password').exists()).toBe(false)
  expect(view.find('#setup-token').exists()).toBe(false)
  expect(completeTenantSetup).not.toHaveBeenCalled()
  view.unmount()
})

it('uploads logo and creates the church only on explicit activation, then opens login', async () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { assign })
  completeTenantSetup.mockResolvedValue(undefined)
  uploadSetupLogo.mockResolvedValue(42)
  const view = render()
  await invite(view)
  await adminDetails(view)
  await next(view)
  await view.get('#church-name').setValue('Midrand Chapel')
  const logo = new File(['logo'], 'logo.png', { type: 'image/png' })
  Object.defineProperty(view.get('#church-logo').element, 'files', { value: [logo] })
  await view.get('#church-logo').trigger('change')
  await next(view)
  await next(view)
  expect(uploadSetupLogo).not.toHaveBeenCalled()
  expect(completeTenantSetup).not.toHaveBeenCalled()
  await next(view)
  expect(uploadSetupLogo).toHaveBeenCalledWith(logo, adminEmail)
  expect(completeTenantSetup).toHaveBeenCalledOnce()
  expect(completeTenantSetup).toHaveBeenCalledWith(expect.objectContaining({
    admin: expect.objectContaining({ email: adminEmail, firstName: 'Ada' }),
    church: expect.objectContaining({ name: 'Midrand Chapel', logoImageId: 42 }),
    ministries: [expect.objectContaining({ ministryKey: 'bible-study' })],
  }))
  expect(assign).toHaveBeenCalledWith('/login')
  view.unmount()
})

it('handles expired setup sessions without submitting and clears password memory', async () => {
  const view = render()
  await invite(view, '2000-01-01T00:00:00Z')
  await adminDetails(view)
  await next(view)
  expect(view.get('h1').text()).toBe('Verify your invitation')
  expect(view.get('[role="alert"]').text()).toContain('session expired')
  expect(clearSetupSession).toHaveBeenCalledOnce()
  expect(completeTenantSetup).not.toHaveBeenCalled()
  await invite(view)
  expect(view.get('#admin-password').element).toHaveProperty('value', '')
  expect(view.get('#admin-password-confirm').element).toHaveProperty('value', '')
  view.unmount()
})

it('keeps the review and entered details when activation fails and allows an intentional retry', async () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { assign })
  completeTenantSetup.mockRejectedValueOnce(new Error('Connection lost')).mockResolvedValueOnce(undefined)
  const view = render()
  await invite(view)
  await adminDetails(view)
  await next(view)
  await view.get('#church-name').setValue('Midrand Chapel')
  await next(view)
  await next(view)
  await next(view)
  expect(view.get('[role="alert"]').text()).toContain('Connection lost')
  expect(view.get('h1').text()).toBe('Ready to get started?')
  expect(assign).not.toHaveBeenCalled()
  await next(view)
  expect(completeTenantSetup).toHaveBeenCalledTimes(2)
  expect(assign).toHaveBeenCalledWith('/login')
  view.unmount()
})


it('preselects and locks all ministries for a demo tenant', async () => {
  const view = mount(SetupChurchWizard, { props: { tenant: { ...tenant, is_demo: true } } })
  expect(view.text()).toContain('Demo workspace.')
  await invite(view)
  await adminDetails(view)
  await next(view)
  await view.get('#church-name').setValue('Midrand Chapel')
  await next(view)
  expect(view.get('h1').text()).toBe('All ministries included')
  const choices = view.findAll('input[type="checkbox"]')
  expect(choices.length).toBeGreaterThan(10)
  expect(choices.every(c => (c.element as HTMLInputElement).checked && (c.element as HTMLInputElement).disabled)).toBe(true)
  expect(view.find('input[value="custom"]').exists()).toBe(false)
  await next(view)
  expect(view.text()).toContain('Review')
  view.unmount()
})
