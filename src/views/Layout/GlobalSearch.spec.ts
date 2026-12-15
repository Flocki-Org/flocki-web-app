import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import GlobalSearch from './GlobalSearch.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get: mocks.get } }))
vi.mock('@/accessSession', () => ({ accessIdentity: ref({ user: { id: 4 } }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ fullPath: '/' }), useRouter: () => ({ push: mocks.push }) }))
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks() })

it('debounces global search and opens an exact service match at its original occurrence date', async () => {
  vi.useFakeTimers()
  let finishOld!: (value: unknown) => void
  mocks.get.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
    .mockResolvedValueOnce({ data: [{ kind: 'song', id: 3, title: 'Known Song' },
      { kind: 'service', id: 5, title: 'Christmas', originalDate: '2026-12-25' }] })
  const view = mount(GlobalSearch)
  const field = view.get('input')
  await field.setValue('C')
  await vi.advanceTimersByTimeAsync(350)
  expect(mocks.get).not.toHaveBeenCalled()
  await field.setValue('Chr')
  await vi.advanceTimersByTimeAsync(350)
  await field.setValue('Christmas')
  await vi.advanceTimersByTimeAsync(350)
  expect(mocks.get.mock.calls[0][1].signal.aborted).toBe(true)
  finishOld({ data: [{ kind: 'person', id: 5, title: 'Old result' }] })
  await flushPromises()
  expect(view.text()).not.toContain('Old result')
  expect(view.findAll('[role=option]')[0].text()).toContain('Christmas')
  await view.get('form').trigger('submit')
  expect(mocks.push).toHaveBeenCalledWith({ name: 'service-plan', params: { seriesId: 5, date: '2026-12-25' } })
  expect((field.element as HTMLInputElement).value).toBe('')
  view.unmount()
})
