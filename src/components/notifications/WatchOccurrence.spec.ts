import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import WatchOccurrence from './WatchOccurrence.vue'
const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/axios', () => ({ axios: api }))
afterEach(() => vi.resetAllMocks())
it('ignores a slow response for a previous service and keeps state when a toggle fails', async () => {
  let resolveOld!: (reply: unknown) => void
  api.get.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    .mockResolvedValueOnce({ data: { watching: false } })
  api.put.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ data: { watching: true } })
  const view = mount(WatchOccurrence, { props: { seriesId: 1, date: '2026-12-20', service: true } })
  await view.setProps({ seriesId: 2, date: '2026-12-27' })
  await flushPromises()
  resolveOld({ data: { watching: true } })
  await flushPromises()
  expect(view.get('button').attributes('aria-pressed')).toBe('false')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('Try again')
  expect(view.get('button').attributes('aria-pressed')).toBe('false')
  expect(api.put).toHaveBeenLastCalledWith('/notifications/watches/2/2026-12-27', null, { params: { enabled: true } })
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.get('button').attributes('aria-pressed')).toBe('true')
  expect(view.find('[role=alert]').exists()).toBe(false)
})
