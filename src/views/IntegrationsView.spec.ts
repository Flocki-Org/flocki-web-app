import slackMark from '@/assets/slack-mark.svg'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { provideNavigationMenu } from '@/composables/useNavigationMenu'
import IntegrationsView from './IntegrationsView.vue'
import { defaultMenu, linkKey } from '@/utils/sidebarMenu'

const { capability } = vi.hoisted(() => ({ capability: vi.fn() }))
vi.mock('@/accessSession', () => ({
  accessIdentity: { value: { user: { id: 1 } } },
  canOpenRoute: () => true,
}))
vi.mock('@/axios', () => ({
  axios: {
    get: async (url: string) => ({
      data: url === '/notification-rules' ? { canManage: capability() }
        : url === '/navigation/menu-order' ? { sections: [] } : [],
    }),
  },
}))

const Host = defineComponent({
  setup() {
    provideNavigationMenu()
    return () => h(IntegrationsView)
  },
})

async function render(canManage: boolean) {
  capability.mockReturnValue(canManage)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/settings/notifications', name: 'notification-rules', component: { template: '<div />' } },
      { path: '/settings/integrations', name: 'integrations', component: IntegrationsView },
      { path: '/settings/integrations/slack', name: 'slack-settings', component: { template: '<div />' } },
    ],
  })
  await router.push('/settings/integrations')
  const view = mount(Host, { global: { plugins: [router] } })
  expect(view.text()).not.toContain('Notification rules')
  await flushPromises()
  return { view, router }
}

it('links to notification rules only after navigation confirms access', async () => {
  const { view } = await render(true)
  expect(view.get('a[href="/settings/notifications"]').text()).toBe('Notification rules')
  view.unmount()
})

it('shows one Slack card with the logo and opens the existing settings URL', async () => {
  const { view, router } = await render(false)
  expect(view.text()).not.toContain('Notification rules')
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
