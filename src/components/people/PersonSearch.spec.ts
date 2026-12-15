import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import PersonSearch from './PersonSearch.vue'
afterEach(() => vi.useRealTimers())
it('uses the assignment directory and never displays stale or excluded people', async () => {
  vi.useFakeTimers()
  let finishOld!: (value: unknown) => void
  const get = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
    .mockResolvedValueOnce({ data: { items: [{ id: 7, firstName: 'Taylor', lastName: 'Jones' }, { id: 8, firstName: 'Already', lastName: 'Assigned' }] } })
  const view = mount(PersonSearch, { props: { assignmentLookup: true, excludeIds: [8] },
    global: { provide: { axios: { get } }, stubs: { PersonAvatar: true } } })
  await view.get('input').setValue('An')
  await vi.advanceTimersByTimeAsync(250)
  await view.get('input').setValue('Taylor')
  await vi.advanceTimersByTimeAsync(250)
  expect(get.mock.calls[1][0]).toBe('/access/assignment-people')
  expect(get.mock.calls[1][1].params.full_name).toBe('Taylor')
  finishOld({ data: { items: [{ id: 6, firstName: 'Andrew', lastName: 'Outdated' }] } })
  await flushPromises()
  const buttons = view.findAll('button')
  expect(buttons.map(button => button.text())).toEqual(['Taylor Jones'])
  await buttons[0].trigger('click')
  expect(view.emitted('select')).toEqual([[{ id: 7, firstName: 'Taylor', lastName: 'Jones' }]])
  expect(view.find('ul').exists()).toBe(false)
  view.unmount()
})

it('reports a failed lookup and can retry the same search', async () => {
  vi.useFakeTimers()
  const get = vi.fn().mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ data: { items: [{ id: 7, firstName: 'Taylor', lastName: 'Jones' }] } })
  const view = mount(PersonSearch, { global: { provide: { axios: { get } }, stubs: { PersonAvatar: true } } })
  await view.get('input').setValue('Taylor')
  await vi.advanceTimersByTimeAsync(250)
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('Couldn’t search')
  await view.get('[role=alert] button').trigger('click')
  await vi.advanceTimersByTimeAsync(250)
  await flushPromises()
  expect(view.find('[role=alert]').exists()).toBe(false)
  expect(view.get('ul button').text()).toBe('Taylor Jones')
  view.unmount()
})
