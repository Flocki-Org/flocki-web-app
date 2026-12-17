import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import SermonReadView from './SermonReadView.vue'
import SermonDetailView from './SermonDetailView.vue'
import type { Sermon } from '@/api/sermons'

const api = vi.hoisted(() => ({ get: vi.fn(), notes: vi.fn(), image: vi.fn(), series: vi.fn(), sharingDefaults: vi.fn(), save: vi.fn() }))
vi.mock('@/api/sermons', () => ({ sermonsApi: api, sermonError: (_: unknown, fallback: string) => fallback }))
vi.mock('@/accessSession', () => ({ hasPermission: () => false, hasAnyScope: () => false }))

const item: Sermon = {
  id: 18, title: 'Sunday sermon', passage: 'Psalm 23', preacherName: 'Alex Morgan',
  seriesName: 'Psalms', summary: 'Summary for the sermon library.', serviceNotes: 'Service team notes.',
  youtubeUrl: 'https://www.youtube.com/watch?v=example', hasImage: false, shareReady: true,
  canEdit: false, canViewPrivate: false, canEditPrivate: false, canManageLink: false, revision: 1,
}
const unmounts: (() => void)[] = []
beforeEach(() => {
  vi.resetAllMocks()
  api.series.mockResolvedValue([])
  api.sharingDefaults.mockResolvedValue({})
})
afterEach(() => unmounts.splice(0).forEach(fn => fn()))

async function open(record: Sermon, path = '/sermons/18') {
  api.get.mockResolvedValue(record)
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/sermons', name: 'sermons', component: { template: '<div>Sermons</div>' } },
    { path: '/sermons/:id', name: 'sermon-detail', component: SermonReadView },
    { path: '/sermons/:id/edit', name: 'sermon-edit', component: SermonDetailView },
  ] })
  await router.push(path)
  const view = mount(RouterView, { global: { plugins: [router], provide: { axios: { get: vi.fn() } } } })
  await flushPromises()
  unmounts.push(() => view.unmount())
  return { view, router }
}

describe('sermon view before edit', () => {
  it('shows meaningful details without forms, editor requests, or private notes for a view-only user', async () => {
    const { view } = await open(item)
    expect(view.get('h1').text()).toBe('Sunday sermon')
    for (const details of ['Psalm 23', 'Alex Morgan', 'Psalms', 'Summary for the sermon library.', 'Service team notes.']) {
      expect(view.text()).toContain(details)
    }
    expect(view.findAll('input, textarea, select, form')).toHaveLength(0)
    expect(view.find('a[href$="/edit"]').exists()).toBe(false)
    expect(view.text()).not.toContain('Private preaching notes')
    expect(api.notes).not.toHaveBeenCalled()
    expect(api.series).not.toHaveBeenCalled()
    expect(api.sharingDefaults).not.toHaveBeenCalled()
  })

  it('opens the edit form only after an eligible editor clicks Edit and returns to view after save', async () => {
    const { view, router } = await open({ ...item, canEdit: true })
    expect(view.find('form').exists()).toBe(false)
    const edit = view.get('a[href="/sermons/18/edit"]')
    expect(edit.text()).toBe('Edit')
    await edit.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('sermon-edit')
    expect(view.get('h1').text()).toBe('Edit sermon')
    expect(view.find('form').exists()).toBe(true)
    api.save.mockResolvedValue({ ...item, canEdit: true })
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(api.save).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('sermon-detail')
    expect(view.find('form').exists()).toBe(false)
  })

  it('does not show a form on a direct edit URL when the API denies edit capability', async () => {
    const { view } = await open(item, '/sermons/18/edit')
    expect(view.get('[role="alert"]').text()).toMatch(/don’t have permission to edit/)
    expect(view.find('form').exists()).toBe(false)
    expect(api.series).not.toHaveBeenCalled()
    expect(api.sharingDefaults).not.toHaveBeenCalled()
  })

  it('loads permissioned notes on demand and keeps them as text on the view', async () => {
    const { view } = await open({ ...item, canViewPrivate: true })
    expect(api.notes).not.toHaveBeenCalled()
    api.notes.mockResolvedValue({ outline: 'Private outline', manuscript: 'Private manuscript' })
    await view.findAll('button').find(b => b.text() === 'Open private notes')!.trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Private outline')
    expect(view.text()).toContain('Private manuscript')
    expect(view.find('textarea').exists()).toBe(false)
    expect(view.find('a[href$="/edit"]').exists()).toBe(false)
  })

  it('allows a private-notes-only editor to edit just that material', async () => {
    const { view } = await open({ ...item, canViewPrivate: true, canEditPrivate: true })
    expect(view.get('a[href$="/edit"]').text()).toBe('Edit private notes')
    await view.get('a[href$="/edit"]').trigger('click')
    await flushPromises()
    expect(view.text()).not.toContain('Save sermon')
    api.notes.mockResolvedValue({ outline: 'Private outline' })
    await view.findAll('button').find(b => b.text() === 'Open private notes')!.trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Save private notes')
    expect(view.get('textarea').element.value).toBe('Private outline')
    expect(api.series).not.toHaveBeenCalled()
  })
})
