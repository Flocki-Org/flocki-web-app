import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import SongLabelResultsView from './SongLabelResultsView.vue'
import { songLabelRoute } from './songClassification'

const empty = { template: '<div />' }

async function setup(query: Record<string, string>) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/worship/labels', name: 'song-label-results', component: SongLabelResultsView },
    { path: '/worship', name: 'songs', component: empty },
    { path: '/worship/:id', name: 'song', component: empty },
  ] })
  const get = vi.fn().mockResolvedValue({ data: { items: [{ id: 85, code: 'A11', name: 'All Sufficient Merit', songKey: 'C' }], pages: 3, total: 41 } })
  await router.push({ name: 'song-label-results', query })
  const view = mount(SongLabelResultsView, { global: { plugins: [router], provide: { axios: { get } } } })
  await flushPromises()
  return { view, get }
}

describe('exact song label results', () => {
  it('uses only the category and exact label even when a broad query is present', async () => {
    const { view, get } = await setup({ kind: 'themes', label: 'Grace', q: 'different words', page: '2' })
    const [url, options] = get.mock.calls[0]!
    expect(url).toBe('/songs')
    expect(options.params).toEqual({ classification_kind: 'themes', classification_label: 'Grace', sort_by: 'code', page_size: 20, page: 2 })
    expect(view.find('input[type="search"]').exists()).toBe(false)
    expect(view.text()).toContain('Only songs assigned this exact label are shown.')
    expect(view.findAll('a').at(-1)?.attributes('href')).toContain('fromLabel=1')
  })

  it('never makes an unfiltered request for invalid categories', async () => {
    const { view, get } = await setup({ kind: 'unknown', label: 'Grace' })
    expect(get).not.toHaveBeenCalled()
    expect(view.text()).toContain('Choose a theme')
  })

  it('preserves the label category and text in its navigation target', () => {
    expect(songLabelRoute('scripture_references', 'John 10:27-29', 3)).toEqual({
      name: 'song-label-results', query: { kind: 'scripture_references', label: 'John 10:27-29', page: '3' },
    })
  })
})
