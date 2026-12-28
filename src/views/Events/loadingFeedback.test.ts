import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ServicesView from './ServicesView.vue'
import CcliReportView from '../Worship/CcliReportView.vue'

const { upcomingServices, pastServices, songUsage } = vi.hoisted(() => ({
  upcomingServices: vi.fn(),
  pastServices: vi.fn(),
  songUsage: vi.fn(),
}))
vi.mock('@/api/events', () => ({ eventsApi: { upcomingServices, pastServices, songUsage } }))

function deferred<T>() {
  let resolve!: (result: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const config = { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } }

afterEach(() => vi.resetAllMocks())

describe('request loading feedback', () => {
  it('only shows an empty services list after a successful empty response', async () => {
    const pending = deferred<unknown[]>()
    upcomingServices.mockReturnValue(pending.promise)
    const view = mount(ServicesView, config)
    expect(view.get('[role="status"]').text()).toBe('Loading services…')
    expect(view.text()).not.toContain('No services')
    pending.resolve([])
    await flushPromises()
    expect(view.find('[role="status"]').exists()).toBe(false)
    expect(view.text()).toContain('No services')
    view.unmount()
  })

  it('does not let an older response hide the loading state of a newer range', async () => {
    const older = deferred<unknown[]>()
    const newer = deferred<unknown[]>()
    upcomingServices.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const view = mount(ServicesView, config)
    await view.get('select').setValue('90')
    older.resolve([])
    await flushPromises()
    expect(view.get('[role="status"]').text()).toBe('Loading services…')
    expect(view.text()).not.toContain('No services')
    newer.reject(new Error('Failed'))
    await flushPromises()
    expect(view.get('[role="alert"]').text()).toContain("Couldn't load services.")
    expect(view.text()).not.toContain('No services')
    view.unmount()
  })

  it('retries a failed CCLI report without flashing a false empty state', async () => {
    const initial = deferred<unknown[]>()
    const retry = deferred<unknown[]>()
    songUsage.mockReturnValueOnce(initial.promise).mockReturnValueOnce(retry.promise)
    const view = mount(CcliReportView, config)
    expect(view.get('[role="status"]').text()).toBe('Loading report…')
    initial.reject(new Error('Failed'))
    await flushPromises()
    expect(view.text()).not.toContain('No songs were used')
    await view.get('[role="alert"] button').trigger('click')
    expect(view.get('[role="status"]').text()).toBe('Loading report…')
    retry.resolve([{ songId: 1, name: 'Be Thou My Vision', timesUsed: 1, lastUsed: null }])
    await flushPromises()
    expect(view.find('[role="status"]').exists()).toBe(false)
    expect(view.text()).toContain('Be Thou My Vision')
    view.unmount()
  })
})

it('loads past plans separately and returns to the selected upcoming range', async () => {
  upcomingServices.mockResolvedValue([])
  pastServices.mockResolvedValue([])
  const view = mount(ServicesView, config)
  await view.get('select').setValue('90')
  await view.get('.period button:last-child').trigger('click')
  expect(pastServices).toHaveBeenCalledWith(90)
  await view.get('.period button:first-child').trigger('click')
  expect(upcomingServices).toHaveBeenLastCalledWith(90)
  view.unmount()
})
