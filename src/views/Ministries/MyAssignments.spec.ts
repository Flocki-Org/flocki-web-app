import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import MyAssignments from './MyAssignments.vue'

const { get, post, push } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get, post } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push }) }))
const duty = { id: 14, revision: 2, label: 'Welcome', note: 'Arrive 15 minutes early', ministry: 'Hospitality', team: 'Blue', date: '2030-01-03', time: null, response: null }
const data = { start: '2030-01-01', end: '2030-01-30', linked: true, assignments: [duty] }
beforeEach(() => {
  vi.resetAllMocks()
  get.mockResolvedValue({ data: structuredClone(data) })
})

it('shows a month of duties and allows changing a personal reply on the same page', async () => {
  post.mockResolvedValueOnce({ data: { response: 'accepted' } }).mockResolvedValueOnce({ data: { response: 'tentative' } })
  const view = mount(MyAssignments)
  const click = async (text: string) => {
    await view.findAll('button').find(b => b.text() === text)!.trigger('click')
    await flushPromises()
  }
  await flushPromises()
  expect(get).toHaveBeenCalledWith('/ministry-rosters/mine', { params: { offset: 0 } })
  expect(view.text()).toContain('1 awaiting reply')
  expect(view.text()).toContain('Hospitality · Blue')
  expect(view.text()).toContain('Arrive 15 minutes early')
  const changed = vi.fn()
  window.addEventListener('flocki-navigation-count-changed', changed)
  await click('Accept')
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ detail: 'my-assignments' }))
  window.removeEventListener('flocki-navigation-count-changed', changed)
  expect(post).toHaveBeenCalledWith('/ministry-rosters/mine/14', {
    revision: 2, response: 'accepted', date: duty.date, time: null,
  })
  expect(view.text()).not.toContain('awaiting reply')
  await click('Change response')
  await click('Tentatively accept')
  expect(view.get('[role="status"]').text()).toContain('Tentative')
  await view.get('button[aria-label="Next 30 days"]').trigger('click')
  expect(push).toHaveBeenCalledWith({ name: 'my-assignments', query: { offset: 30 } })
})

it('does not report success when the roster changed', async () => {
  post.mockRejectedValueOnce({ response: { status: 409 } })
  const view = mount(MyAssignments)
  await flushPromises()
  await view.findAll('button').find(b => b.text() === 'Decline')!.trigger('click')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('changed')
  expect(view.text()).toContain('1 awaiting reply')
})

it('explains an unlinked account without offering any roster actions', async () => {
  get.mockResolvedValue({ data: { ...data, linked: false, assignments: [] } })
  const view = mount(MyAssignments)
  await flushPromises()
  expect(view.text()).toContain('link your account')
  expect(view.find('[role="group"]').exists()).toBe(false)
})
