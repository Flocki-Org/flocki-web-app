import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import MyAssignments from './MyAssignments.vue'

const { get, post, push, replace, query } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn(), replace: vi.fn(), query: {} as Record<string,string> }))
vi.mock('@/axios', () => ({ axios: { get, post } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query }), useRouter: () => ({ push, replace }) }))
const duty = { id: 14, revision: 2, label: 'Welcome', note: 'Arrive 15 minutes early', ministry: 'Hospitality', team: 'Blue', date: '2030-01-03', time: null, response: null }
const data = { start: '2030-01-01', end: '2030-01-30', linked: true, assignments: [duty] }
beforeEach(() => {
  vi.resetAllMocks()
  for (const key of Object.keys(query)) delete query[key]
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

it('keeps the dashboard pending filter while paging and offers a route back to all replies', async () => {
  query.pending = '1'
  get.mockResolvedValue({ data: { ...data, assignments: [{ ...duty, response:'accepted' }] } })
  const view = mount(MyAssignments)
  await flushPromises()
  expect(view.text()).toContain('All caught up')
  expect(view.find('li').exists()).toBe(false)
  await view.get('[aria-label="Next 30 days"]').trigger('click')
  expect(push).toHaveBeenCalledWith({ name:'my-assignments', query:{ pending:'1', offset:30 } })
  await view.get('.empty button').trigger('click')
  expect(replace).toHaveBeenCalledWith({ name:'my-assignments', query:{} })
})

it('filters by reply and keeps duties chronological', async () => {
  query.reply = 'accepted'
  get.mockResolvedValue({data:{...data,assignments:[
    {...duty, id:3, label:'Late', response:'accepted', date:'2030-01-09'},
    duty, {...duty, id:1, label:'Early', response:'accepted'},
  ]}})
  const view = mount(MyAssignments)
  await flushPromises()
  expect(view.findAll('li h2').map(x=>x.text())).toEqual(['Early','Late'])
  await view.get('select').setValue('tentative')
  expect(replace).toHaveBeenCalledWith({name:'my-assignments',query:{reply:'tentative'}})
})

it('blocks acceptance for unavailable dates while keeping decline available', async () => {
  get.mockResolvedValue({data:{...data, absences:[], assignments:[{...duty,unavailable:true}]}})
  const view = mount(MyAssignments)
  await flushPromises()
  expect(view.get('.choose-accepted').attributes('disabled')).toBeDefined()
  expect(view.get('.choose-tentative').attributes('disabled')).toBeDefined()
  expect(view.get('.choose-declined').attributes('disabled')).toBeUndefined()
  await view.get('.availability').trigger('click')
  expect(view.get('#availability').isVisible()).toBe(true)
})
