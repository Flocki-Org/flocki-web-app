import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import CcliReportView from './CcliReportView.vue'
const api = vi.hoisted(() => ({ songUsage: vi.fn(), ccliReportCsv: vi.fn() }))
vi.mock('@/api/events', () => ({ eventsApi: api }))
afterEach(() => vi.resetAllMocks())
const mountReport = () => mount(CcliReportView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
const download = (view: ReturnType<typeof mountReport>) => view.findAll('button').find(button => button.text() === 'Download CSV')!

it('shows a download error without discarding the usage report and retries the export', async () => {
  api.songUsage.mockResolvedValue([{ songId: 3, name: 'The Psalm', ccliNumber: '12345', timesUsed: 2 }])
  api.ccliReportCsv.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce('Song\r\nThe Psalm')
  const original = globalThis.URL
  class TestURL extends original {
    static createObjectURL = vi.fn(() => 'blob:csv')
    static revokeObjectURL = vi.fn()
  }
  vi.stubGlobal('URL', TestURL)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  try {
    const view = mountReport()
    await flushPromises()
    expect(view.text()).toContain('The Psalm')
    await download(view).trigger('click')
    await flushPromises()
    expect(view.get('[role=alert]').text()).toContain('download')
    expect(view.text()).toContain('The Psalm')
    expect(click).not.toHaveBeenCalled()
    await download(view).trigger('click')
    await flushPromises()
    expect(view.find('[role=alert]').exists()).toBe(false)
    expect(click).toHaveBeenCalledOnce()
    expect(TestURL.revokeObjectURL).toHaveBeenCalledWith('blob:csv')
  } finally { click.mockRestore(); vi.unstubAllGlobals() }
})

it('submits the selected native date range without converting dates into timestamps', async () => {
  api.songUsage.mockResolvedValue([])
  const view = mountReport()
  await flushPromises()
  const dates = view.findAll('input[type="date"]')
  expect(dates).toHaveLength(2)
  await dates[0].setValue('2026-11-30')
  await dates[1].setValue('2026-12-01')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.songUsage).toHaveBeenLastCalledWith('2026-11-30', '2026-12-01')
})

it('requires an updated report before exporting a changed date range', async () => {
  api.songUsage.mockResolvedValue([])
  const view = mountReport()
  await flushPromises()
  expect(download(view).attributes('disabled')).toBeUndefined()
  view.getComponent({ name: 'DateRangeFields' }).vm.$emit('update:start', '2019-01-01')
  await flushPromises()
  expect(download(view).attributes('disabled')).toBeDefined()
  expect(view.text()).toContain('Select Update')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(download(view).attributes('disabled')).toBeUndefined()
  expect(api.songUsage).toHaveBeenLastCalledWith('2019-01-01', expect.any(String))
})
