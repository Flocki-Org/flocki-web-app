import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { RouterLinkStub } from '@vue/test-utils'
import MainSidebar from './MainSidebar.vue'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get } }))
vi.mock('@/accessSession', () => ({ accessIdentity: ref({ user: { id: 1 } }), canOpenRoute: () => true }))
vi.mock('@/composables/useSidebar', () => ({ useSidebar: () => ({ isOpen: ref(false), close: vi.fn() }) }))
vi.mock('@/imageUtils', () => ({ getFullImageUrl: () => '/demo-logo.png' }))
vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'songs', path: '/worship', params: {} }) }))

it('keeps the ministry Groups and Roster links under Worship without the old Worship Group shortcut', async () => {
  get.mockResolvedValue({ data: [{ id: 12, name: 'Worship', worship: true, groups: [{ id: 9 }, { id: 10 }], roster: true }] })
  const view = mount(MainSidebar, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const worship = view.findAll('li').find(row => row.find('[aria-expanded="true"]').exists() && row.get('[aria-expanded="true"]').text() === 'Worship')
  expect(worship).toBeDefined()
  const links = worship!.findAllComponents(RouterLinkStub).map(link => ({ text: link.text(), to: link.props('to') }))
  expect(links.filter(link => link.text === 'Groups')).toEqual([{
    text: 'Groups', to: { name: 'ministry-groups', params: { ministryId: 12 } },
  }])
  expect(links.find(link => link.text === 'Roster')?.to).toEqual({ name: 'ministry-schedule', params: { id: 12 } })
  expect(links.some(link => link.text === 'Song library')).toBe(true)
  expect(links.some(link => /worship group/i.test(link.text))).toBe(false)
  view.unmount()
})
