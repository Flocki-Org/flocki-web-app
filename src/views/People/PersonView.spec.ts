import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createORM } from 'pinia-orm'
import { expect, it, vi } from 'vitest'
import PersonView from './PersonView.vue'
import SlackPersonLink from '@/components/people/SlackPersonLink.vue'
import TelegramPersonLink from '@/components/people/TelegramPersonLink.vue'
import { emptyField } from '@/components/people/customFields'

const { hasPermission, routeParams } = vi.hoisted(() => ({
  hasPermission: vi.fn(),
  routeParams: { id: "40" },
}))

vi.mock('@/accessSession', () => ({ accessIdentity: { value: null }, hasPermission }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'person', params: routeParams, query: {}, fullPath: '/people/' + routeParams.id }),
  useRouter: () => ({ push: vi.fn() }),
  onBeforeRouteLeave: vi.fn(),
  onBeforeRouteUpdate: vi.fn(),
}))

async function render(canViewFlows: boolean, status = 'visitor', custom = false, manageSlack = false, failOnce = false) {
  const id = Number(routeParams.id) + 1
  routeParams.id = String(id)
  hasPermission.mockImplementation((key: string) =>
    key === 'people.view' || (canViewFlows && key === 'people_flows.view') || (custom && key === 'custom_fields.view') || (manageSlack && key === 'integrations.manage'))
  const get = vi.fn(async (path: string) => {
    if (path === `/people/${id}`) {
      if (failOnce) {
        failOnce = false
        throw new Error('Unavailable')
      }
      return { data: { id, firstName: 'Alexandra', lastName: 'Nkosi', email: 'alex@example.org', mobileNumber: '0123456789', lifecycleStatus: status } }
    }
    if (path === `/people/${id}/custom-fields/profile`) {
      return { data: { revision: 'sample', sections: [
        {id:1,name:'Serving preferences',displayOrder:0,fields:[{...emptyField(1),id:9,name:'Availability',value:'Sundays',canEdit:true}]},
        {id:2,name:'Training',displayOrder:10,fields:[{...emptyField(2),id:10,name:'Certification',value:'Completed',canEdit:false}]},
      ] } }
    }
    if (path === '/people-flows') {
      return { data: [{ id: 7, name: 'Visitor follow-up', steps: [{ id: 3, name: 'Welcome call' }] }] }
    }
    if (path === `/people/${id}/flows`) {
      return { data: { active: [{ id: 9, flow: 7, step: 3, credits: [], entered: '2026-12-15T08:00:00Z' }], history: [] } }
    }
    return { data: [] }
  })
  const view = mount(PersonView, {
    global: {
      plugins: [createPinia().use(createORM())],
      provide: { axios: { get } },
      stubs: { RouterLink: RouterLinkStub, PersonAvatar: true, PersonEditor: true, ImageCropperUploader: true, Dialog: true, TelegramPersonLink: true, SlackPersonLink: true },
    },
  })
  await flushPromises()
  return { view, get, id }
}

it('puts the active flows card beside profile details while preserving the board link', async () => {
  const { view } = await render(true)
  const aside = view.get('.app-detail-grid > .app-detail-aside')
  expect(aside.get('section').text()).toContain('Active flows')
  expect(aside.get('section').text()).toContain('Welcome call')
  expect(aside.getComponent(RouterLinkStub).props('to')).toBe('/people/flows/7?card=9')
  expect(view.get('.app-detail-primary').text()).toContain('Basic Information')
  expect(view.get('.app-detail-primary').text()).not.toContain('Active flows')
  view.unmount()
})

it.each([[false, 'visitor'], [true, 'archived']] as const)(
  'does not fetch flows when permission is %s and profile status is %s',
  async (canViewFlows, status) => {
    const { view, get, id } = await render(canViewFlows, status)
    expect(view.get('.app-detail-aside').text()).not.toContain('Active flows')
    expect(get).not.toHaveBeenCalledWith(`/people/${id}/flows`)
    view.unmount()
  },
)


it('shows the original profile first and exposes each permitted custom section as a top-level tab', async () => {
  const {view,get,id} = await render(true, 'visitor', true)
  const tabs = view.get('[role="tablist"]')
  expect(tabs.findAll('[role="tab"]').map(tab=>tab.text())).toEqual(['Profile','Serving preferences','Training','Communications'])
  expect(tabs.findAll('[role="tab"]')[0]?.attributes('aria-selected')).toBe('true')
  expect(view.get('.app-detail-grid').isVisible()).toBe(true)
  expect(view.get('.app-detail-aside').text()).toContain('Active flows')
  expect(view.text()).not.toContain('Availability')
  await tabs.findAll('[role="tab"]')[1]!.trigger('click')
  expect(view.get('[id$="-main-panel"]').attributes('style')).toContain('display: none')
  expect(view.get('[id$="-custom-panel"]').text()).toContain('Availability')
  expect(view.find('nav[aria-label="Custom profile sections"]').exists()).toBe(false)
  await tabs.findAll('[role="tab"]')[2]!.trigger('click')
  expect(view.text()).toContain('Certification')
  expect(view.findAll('button').some(b=>b.text()==='Edit details' && b.classes().includes('app-action-secondary'))).toBe(false)
  await tabs.findAll('[role="tab"]')[0]!.trigger('click')
  expect(view.get('.app-detail-grid').isVisible()).toBe(true)
  expect(get.mock.calls.filter(call=>call[0]===`/people/${id}/custom-fields/profile`)).toHaveLength(1)
  view.unmount()
})

it('does not request or display custom tabs without permission', async () => {
  const {view,get,id} = await render(false)
  expect(view.get('[role="tablist"]').findAll('[role="tab"]').map(tab=>tab.text())).toEqual(['Profile','Communications'])
  expect(get).not.toHaveBeenCalledWith(`/people/${id}/custom-fields/profile`)
  expect(view.get('.app-detail-grid').isVisible()).toBe(true)
  view.unmount()
})


it('moves Telegram into Communications without moving active People Flows', async () => {
  const {view} = await render(true)
  expect(view.find('telegram-person-link-stub').exists()).toBe(false)
  expect(view.get('.app-detail-aside').text()).toContain('Active flows')
  const tabs = view.get('[role="tablist"]')
  await tabs.findAll('[role="tab"]').find(tab=>tab.text()==='Communications')!.trigger('click')
  expect(view.get('[id$="-communications-panel"]').find('telegram-person-link-stub').exists()).toBe(true)
  expect(view.get('[id$="-main-panel"]').attributes('style')).toContain('display: none')
  expect(view.find('slack-person-link-stub').exists()).toBe(false)
  await tabs.findAll('[role="tab"]')[0]!.trigger('click')
  expect(view.get('[id$="-main-panel"]').attributes('style')).not.toContain('display: none')
  view.unmount()
})


it('shows the Slack and Telegram cards together for an integration administrator', async () => {
  const {view,id} = await render(true, 'visitor', false, true)
  expect(view.find('slack-person-link-stub').exists()).toBe(false)
  await view.get('[role="tablist"]').findAll('[role="tab"]').find(tab=>tab.text()==='Communications')!.trigger('click')
  const panel = view.get('[id$="-communications-panel"]')
  expect(panel.getComponent(SlackPersonLink).props('personId')).toBe(id)
  expect(panel.getComponent(TelegramPersonLink).props('personId')).toBe(id)
  view.unmount()
})

it('links profile contact details and keeps the profile and action menus exclusive', async () => {
  const { view } = await render(false)
  expect(view.get('a[href="mailto:alex@example.org"]').text()).toBe('alex@example.org')
  expect(view.get('a[href="tel:0123456789"]').text()).toBe('0123456789')
  await view.get('[aria-label="Profile photo"]').trigger('click')
  expect(view.text()).toContain('Choose Profile Image')
  await view.get('[aria-label="Person actions"]').trigger('click')
  expect(view.text()).not.toContain('Choose Profile Image')
  expect(view.text()).toContain('Archive person')
  view.unmount()
})

it('offers a retry when the profile cannot be loaded', async () => {
  const { view } = await render(false, 'visitor', false, false, true)
  expect(view.find('.app-detail-grid').exists()).toBe(false)
  await view.get('.app-page-section button').trigger('click')
  await flushPromises()
  expect(view.get('h1').text()).toContain('Nkosi')
  view.unmount()
})
