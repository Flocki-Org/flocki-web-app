import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import RosterReply from './RosterReply.vue'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/axios', () => ({ axios: { post } }))
const token = 'a'.repeat(43)
const duty = { label: 'Sound desk', note: 'Arrive 15 minutes early', ministry: 'Worship', team: 'Blue', service: 'Sunday service', date: '2030-01-06', time: '09:00:00' }
beforeEach(() => {
  post.mockReset()
  window.history.replaceState(null, '', '/roster-reply#tentative.' + token)
})

it('previews without replying and submits only on explicit confirmation', async () => {
  post.mockResolvedValueOnce({ data: duty }).mockResolvedValueOnce({ data: { response: 'declined' } })
  const view = mount(RosterReply)
  await flushPromises()
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith('/ministry-rosters/invitation/preview', { token })
  expect(view.text()).toContain('Sound desk')
  expect(view.text()).toContain('Arrive 15 minutes early')
  expect(view.get<HTMLInputElement>('input[value="tentative"]').element.checked).toBe(true)
  await view.get('input[value="declined"]').setValue()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenLastCalledWith('/ministry-rosters/invitation/reply', {
    token, response: 'declined', date: duty.date, time: duty.time,
  })
  expect(location.hash).toBe('')
  expect(view.text()).toContain('Declined')
  expect(view.find('form').exists()).toBe(false)
  expect(view.get('a').attributes('href')).toBe('/my-assignments')
})

it('requires a new confirmation after a schedule change', async () => {
  post.mockResolvedValueOnce({ data: duty }).mockRejectedValueOnce({ response: { status: 409 } })
    .mockResolvedValueOnce({ data: { ...duty, time: '15:00:00' } })
  const view = mount(RosterReply)
  await flushPromises()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('schedule changed')
  expect(view.text()).toContain('15:00')
  expect(post).toHaveBeenCalledTimes(3)
})

it('sends a used link to the authenticated page without showing another reply form', async () => {
  post.mockRejectedValueOnce({ response: { status: 410 } })
  const view = mount(RosterReply)
  await flushPromises()
  expect(view.find('form').exists()).toBe(false)
  expect(view.get('a').attributes('href')).toBe('/my-assignments')
  expect(location.hash).toBe('')
})

it('uses the invitation language without translating authored duty names or reply codes', async () => {
  const { setLanguage } = await import('@/i18n')
  await setLanguage('es')
  post.mockResolvedValueOnce({ data: { ...duty, displayLocale: 'de' } }).mockResolvedValueOnce({ data: { response: 'accepted' } })
  const view = mount(RosterReply)
  try {
    await vi.waitFor(() => expect(view.text()).toContain('Zusagen'))
    expect(view.text()).toContain('Worship')
    expect(view.text()).toContain('09:00')
    await view.get('select').setValue('es')
    await vi.waitFor(() => expect(view.text()).toContain('Aceptar'))
    expect(post).toHaveBeenCalledTimes(1)
    await view.get('input[value="accepted"]').setValue()
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(post).toHaveBeenLastCalledWith('/ministry-rosters/invitation/reply', {
      token, response: 'accepted', date: duty.date, time: duty.time,
    })
    expect(view.text()).toContain('Respuesta guardada')
  } finally {
    view.unmount()
    await setLanguage('en')
  }
})
