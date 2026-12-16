import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createORM } from 'pinia-orm'
import { afterEach, expect, it, vi } from 'vitest'
import PeopleListView from './PeopleListView.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const people = [
  { id: 41, firstName: 'Alexandra', preferredName: 'Lex', lastName: 'Van der Westhuizen-Nkosi', lifecycleStatus: 'regular_attender', email: 'lex@example.org' },
  { id: 42, firstName: 'Michael', lastName: 'Dube', mobileNumber: '011 555 0123' },
]

afterEach(() => vi.unstubAllGlobals())

function render() {
  let onResize: (entries: ResizeObserverEntry[]) => void
  class TestResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) { onResize = entries => callback(entries, this) }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', TestResizeObserver)

  const get = vi.fn().mockResolvedValue({ data: { items: people, page: 1, size: 10, total: 21 } })
  const view = mount(PeopleListView, {
    global: {
      plugins: [createPinia().use(createORM())],
      provide: { axios: { get } },
      stubs: { RouterLink: RouterLinkStub, PersonAvatar: true, UserProfilePopup: true, Dialog: true },
    },
  })
  async function setWidth(width: number) {
    onResize([{ contentRect: { width } } as ResizeObserverEntry])
    await flushPromises()
  }
  return { view, get, setWidth }
}

it('gives the compact row a full preferred name and contact details without losing the profile link or desktop table', async () => {
  const { view, setWidth } = render()
  await flushPromises()

  const compact = view.get('[aria-label="People"]')
  const links = compact.findAllComponents(RouterLinkStub)
  expect(links[0]?.text()).toContain('Lex Van der Westhuizen-Nkosi')
  expect(links[0]?.text()).toContain('Alexandra')
  expect(links[0]?.text()).toContain('Regular attender')
  expect(links[0]?.text()).toContain('lex@example.org')
  expect(links[0]?.props('to')).toEqual({ name: 'person', params: { id: 41 } })
  expect(links[1]?.text()).toContain('011 555 0123')
  expect(view.find('table').exists()).toBe(false)
  await setWidth(1000)
  expect(view.find('[aria-label="People"]').exists()).toBe(false)
  expect(view.get('table').text()).toContain('Last name')
  expect(view.get('table').text()).toContain('Created')
  view.unmount()
})

it('keeps compact and table selections in sync and shares search and paging across layouts', async () => {
  const { view, get, setWidth } = render()
  await flushPromises()

  const mobileCheckboxes = () => view.findAll<HTMLInputElement>('.people-results-compact input[type="checkbox"]')
  await mobileCheckboxes()[1]!.setValue(true)
  await setWidth(1000)
  const desktopCheckboxes = view.findAll<HTMLInputElement>('table input[type="checkbox"]')
  expect(desktopCheckboxes[1]!.element.checked).toBe(true)
  expect(desktopCheckboxes[2]!.element.checked).toBe(false)
  await desktopCheckboxes[0]!.setValue(true)
  await setWidth(320)
  expect(mobileCheckboxes().every(input => input.element.checked)).toBe(true)
  await mobileCheckboxes()[2]!.setValue(false)
  expect(mobileCheckboxes()[0]!.element.checked).toBe(false)

  await view.get('[aria-label="Next page"]').trigger('click')
  expect(get).toHaveBeenLastCalledWith('/people', { params: { page: 2, page_size: 10 } })
  await flushPromises()
  await view.get('input[type="search"]').setValue('Lex')
  await view.get('input[type="search"]').trigger('keydown.enter')
  expect(get).toHaveBeenLastCalledWith('/people', { params: { page: 1, page_size: 10, full_name: 'Lex' } })
  view.unmount()
})
