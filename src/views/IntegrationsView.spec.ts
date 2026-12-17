import slackMark from '@/assets/slack-mark.svg'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it } from 'vitest'
import IntegrationsView from './IntegrationsView.vue'
import { defaultMenu, linkKey } from '@/utils/sidebarMenu'

it('shows one Slack card with the logo and opens the existing settings URL', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/settings/integrations', name: 'integrations', component: IntegrationsView },
      { path: '/settings/integrations/slack', name: 'slack-settings', component: { template: '<div />' } },
    ],
  })
  await router.push('/settings/integrations')
  const view = mount(IntegrationsView, { global: { plugins: [router] } })
  const cards = view.get('[aria-label="Available integrations"]')
  expect(cards.findAll('li')).toHaveLength(1)
  expect(cards.get('img').attributes('src')).toBe(slackMark)
  expect(cards.get('h2').text()).toBe('Slack')
  const link = cards.get('a')
  expect(link.attributes('href')).toBe('/settings/integrations/slack')
  await link.trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/settings/integrations/slack')
  view.unmount()
})

it('replaces the old sidebar label without losing users’ saved menu order', () => {
  const links = defaultMenu.find(item => item.key === 'settings')!.subMenu!
  const integrationLinks = links.filter(link => link.openForPath?.startsWith('/settings/integrations'))
  expect(integrationLinks).toHaveLength(1)
  expect(integrationLinks[0]).toMatchObject({
    name: 'Integrations',
    to: { name: 'integrations' },
    openForPath: '/settings/integrations',
  })
  expect(linkKey(integrationLinks[0]!)).toBe('slack-settings')
})
