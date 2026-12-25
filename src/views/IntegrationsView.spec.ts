import slackMark from '@/assets/slack-mark.svg'
import telegramMark from '@/assets/telegram-mark.svg'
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
      { path: '/settings/integrations/telegram', name: 'telegram-settings', component: { template: '<div />' } },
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

it('shows Slack and Telegram cards and opens the existing settings URLs', async () => {
  const { view, router } = await render(false)
  expect(view.text()).not.toContain('Notification rules')
  const cards = view.get('[aria-label="Available integrations"]')
  expect(cards.findAll('li')).toHaveLength(2)
  const images = cards.findAll('img')
  expect(images[0]!.attributes('src')).toBe(slackMark)
  expect(images[1]!.attributes('src')).toBe(telegramMark)
  expect(cards.findAll('h2').map(node => node.text())).toEqual(['Slack', 'Telegram'])
  const links = cards.findAll('a')
  expect(links[0]!.attributes('href')).toBe('/settings/integrations/slack')
  expect(links[1]!.attributes('href')).toBe('/settings/integrations/telegram')
  await links[1]!.trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/settings/integrations/telegram')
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
