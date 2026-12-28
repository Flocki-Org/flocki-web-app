import { mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it } from 'vitest'
import CoordinatorSetup from './CoordinatorSetup.vue'

const render = (ministryType: string) => mount(CoordinatorSetup, {
  global: { stubs: { RouterLink: RouterLinkStub } },
  props: { ministryType, ministryId: 7, canConfigure: true },
})

it.each(['service-leading', 'preaching', 'corporate-bible-reading'])('skips configuration for %s', type => {
  const view = render(type)
  expect(view.findAllComponents(RouterLinkStub)).toHaveLength(1)
  expect(view.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'ministry-schedule', params: { id: 7 } })
})
it('offers team setup without a coordinator guide', () => {
  const view = render('worship')
  expect(view.text()).toContain('Teams & duties')
  expect(view.find('section').exists()).toBe(false)
  expect(view.getComponent(RouterLinkStub).props('to')).toEqual({
    name: 'ministry-schedule', params: { id: 7 }, query: { setup: '1' },
  })
})
