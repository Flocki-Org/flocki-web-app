import { mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it } from 'vitest'
import CoordinatorSetup from './CoordinatorSetup.vue'

const render = (ministryType: string) => mount(CoordinatorSetup, {
  global: { stubs: { RouterLink: RouterLinkStub } },
  props: { ministryType, ministryId: 7, groups: [
    { id: 1, name: 'Everyone', automatic: true }, { id: 2, name: 'Team A' },
  ] },
})

it.each(['service-leading', 'preaching', 'corporate-bible-reading'])('skips configuration for %s', type => {
  const view = render(type)
  expect(view.findAllComponents(RouterLinkStub)).toHaveLength(1)
  expect(view.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'ministry-schedule', params: { id: 7 } })
})
it('excludes combined lists and links directly to team setup', () => {
  const view = render('worship')
  expect(view.text()).toContain('1 group ·')
  expect(view.getComponent(RouterLinkStub).props('to')).toEqual({
    name: 'ministry-schedule', params: { id: 7 }, query: { setup: '1' },
  })
})
