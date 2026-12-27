import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent } from 'vue'
import { setAccessIdentity } from '@/accessSession'
import { createORM } from 'pinia-orm'
import { afterEach, expect, it, vi } from 'vitest'
import PeopleListView from './PeopleListView.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const people = [
  { id: 41, firstName: 'Alexandra', preferredName: 'Lex', lastName: 'Van der Westhuizen-Nkosi', lifecycleStatus: 'regular_attender', email: 'lex@example.org' },
  { id: 42, firstName: 'Michael', lastName: 'Dube', mobileNumber: '011 555 0123' },
]

afterEach(() => {
  vi.unstubAllGlobals()
  setAccessIdentity(null)
})

const DialogStub = defineComponent({
  props: { show: Boolean, title: String, isForm: Boolean },
  emits: ['submit', 'close'],
  template: `<section v-if="show" :aria-label="title">
    <form v-if="isForm" @submit.prevent="$emit('submit')"><slot /><slot name="controls" /></form>
    <template v-else><slot /><slot name="controls" /></template>
  </section>`,
})

function render(options: {empty?:boolean} = {}) {
  let onResize: (entries: ResizeObserverEntry[]) => void
  class TestResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) { onResize = entries => callback(entries, this) }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', TestResizeObserver)

  const get = vi.fn(async (path: string, _options?: unknown) => {
    if (path === '/people/categories') return { data: options.empty ? [] : [{ id: 3, name: 'Visitors' }] }
    if (path === '/people/41' || path === '/people/42') return {data:{categories:[{id:9,name:'Existing'}]}}
    if (path === '/people/directory/views') return { data: [{ id: 7, name: 'Visitors only', settings: {
      search: '', status: 'visitor', filters: { categoryId: 3 }, columns: ['firstName', 'categories'],
    } }] }
    return { data: { items: people, page: 1, size: 10, total: 21 } }
  })
  const post = vi.fn()
  const patch = vi.fn()
  const put = vi.fn()
  const remove = vi.fn()
  const view = mount(PeopleListView, {
    global: {
      plugins: [createPinia().use(createORM())],
      provide: { axios: { get, post, put, patch, delete: remove } },
      stubs: { RouterLink: RouterLinkStub, PersonAvatar: true, UserProfilePopup: true, Dialog: DialogStub },
    },
  })
  async function setWidth(width: number) {
    onResize([{ contentRect: { width } } as ResizeObserverEntry])
    await flushPromises()
  }
  return { view, get, post, put, patch, remove, setWidth }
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
  await view.get('form[role="search"]').trigger('submit')
  expect(get).toHaveBeenLastCalledWith('/people', { params: { page: 1, page_size: 10, full_name: 'Lex' } })
  view.unmount()
})

it('combines phone, category, age zero and lifecycle filters and resets to page one', async () => {
  const { view, get } = render()
  await flushPromises()
  await view.get('select').setValue('visitor')
  await flushPromises()
  await view.get('[aria-label="Next page"]').trigger('click')
  await flushPromises()
  await view.findAll('button').find(button => button.text() === 'Filters')!.trigger('click')
  await flushPromises()
  const filters = view.get('[aria-label="Filter people"]')
  await filters.get('input[type="tel"]').setValue('011')
  await filters.findAll('input[type="number"]')[0]!.setValue(0)
  await filters.findAll('select')[1]!.setValue(3)
  await filters.get('form').trigger('submit')
  expect(get).toHaveBeenLastCalledWith('/people', { params: {
    page: 1, page_size: 10, lifecycle_status: 'visitor', phone: '011', category_id: 3, age_min: 0,
  } })
  await flushPromises()
  expect(view.find('[aria-label="Filter people"]').exists()).toBe(false)
  expect(view.findAll('button').some(button => button.text().includes('Filters3'))).toBe(true)
  view.unmount()
})

it('applies saved filters and columns, saves current settings, and confirms deletion', async () => {
  const { view, get, post, remove, setWidth } = render()
  const button = (name: string) => view.findAll('button').find(button => button.text() === name)!
  await flushPromises()
  await setWidth(1000)
  await button('Saved views').trigger('click')
  await flushPromises()
  await button('Visitors only').trigger('click')
  await flushPromises()
  expect(get).toHaveBeenLastCalledWith('/people', { params: { page: 1, page_size: 10, lifecycle_status: 'visitor', category_id: 3 } })
  expect(view.get('table').text()).toContain('Categories')
  expect(view.get('table').text()).not.toContain('Last name')

  await button('Columns').trigger('click')
  const columns = view.get('[aria-label="Directory columns"]')
  await columns.findAll('input')[5]!.setValue(true)
  await columns.get('form').trigger('submit')
  expect(view.get('table').text()).toContain('Email')

  post.mockImplementation(async (_url, payload) => ({ data: { id: 8, ...payload } }))
  await button('Saved views').trigger('click')
  await flushPromises()
  const views = view.get('[aria-label="Saved views"]')
  await views.get('input').setValue('New visitors')
  await views.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/people/directory/views', { name: 'New visitors', settings: {
    search: '', status: 'visitor', filters: { categoryId: 3 }, columns: ['firstName', 'email', 'categories'],
  } })

  remove.mockResolvedValue({})
  await button('Saved views').trigger('click')
  await flushPromises()
  await view.get('[aria-label="Delete Visitors only"]').trigger('click')
  expect(remove).not.toHaveBeenCalled()
  await button('Confirm delete').trigger('click')
  expect(remove).toHaveBeenCalledWith('/people/directory/views/7')
  await flushPromises()
  view.unmount()
})

it('only offers export with its permission and exports filtered results without paging', async () => {
  const { view, get } = render()
  await flushPromises()
  expect(view.findAll('button').some(button => button.text() === 'Export CSV')).toBe(false)
  setAccessIdentity({ user: { id: 9, email: 'office@example.org', firstName: '', lastName: '' }, roles: [],
    grants: [{ permission: 'people.export', scope: 'global' }], superadmin: false })
  await flushPromises()
  await view.get('input[type="search"]').setValue('Lex')
  await view.get('form[role="search"]').trigger('submit')
  await flushPromises()
  get.mockRejectedValueOnce({ response: { status: 403 } })
  await view.findAll('button').find(button => button.text() === 'Export CSV')!.trigger('click')
  await flushPromises()
  expect(get).toHaveBeenLastCalledWith('/people/directory/export', { responseType: 'blob', params: {
    full_name: 'Lex', columns: 'firstName,lastName,lifecycleStatus,email,mobileNumber,registeredDate',
  } })
  expect(view.text()).toContain('permission to export people')
  view.unmount()
})

it('only opens merge review for a superadmin with exactly two visible profiles and never merges on selection', async () => {
  const { view, post } = render()
  await flushPromises()
  const selector = '[aria-label="Review duplicate profiles"]'
  expect(view.find(`button${selector}`).exists()).toBe(false)
  setAccessIdentity({ user: { id: 9, email: 'admin@example.org', firstName: '', lastName: '' }, roles: [], grants: [], superadmin: true })
  await flushPromises()
  expect(view.find(`button${selector}`).exists()).toBe(false)
  const compact = view.get('[aria-label="People"]')
  await compact.findAll<HTMLInputElement>('input')[0]!.setValue(true)
  expect(view.get<HTMLButtonElement>(`button${selector}`).element.disabled).toBe(true)
  await compact.findAll<HTMLInputElement>('input')[1]!.setValue(true)
  expect(view.get<HTMLButtonElement>(`button${selector}`).element.disabled).toBe(false)
  await view.get(`button${selector}`).trigger('click')
  await flushPromises()
  expect(view.get(`section${selector}`).text()).toContain('Lex Van der Westhuizen-Nkosi')
  expect(view.get(`section${selector}`).text()).toContain('Michael Dube')
  expect(post).not.toHaveBeenCalled()
  expect(post.mock.calls.some(([path]) => path === '/people/merge')).toBe(false)
  view.unmount()
})


it('renders Custom fields as a full-size secondary navigation action for superadmins', async () => {
  setAccessIdentity({ user: { id: 9, email: 'admin@example.org', firstName: '', lastName: '' }, roles: [], grants: [], superadmin: true })
  const { view } = render()
  await flushPromises()
  const link = view.findAllComponents(RouterLinkStub).find(item => item.text() === 'Custom fields')
  expect(link?.props('to')).toEqual({ name: 'people-settings' })
  expect(link?.classes()).toContain('app-action-secondary')
  expect(link?.classes()).not.toContain('app-toolbar-btn')
  view.unmount()
})

function directoryUser(...permissions: string[]) {
  setAccessIdentity({user:{id:9,email:'test@example.org',firstName:'Ann',lastName:'Smith'},
    roles:[], grants:permissions.map(permission=>({permission,scope:'global'})),superadmin:false})
}

it('creates the first category without requiring a selection', async () => {
  directoryUser('people.view','people.create')
  const { view, post, patch } = render({empty:true})
  await flushPromises()
  await view.findAll('button').find(b=>b.text()==='Categories')!.trigger('click')
  await flushPromises()
  const panel = view.get('[aria-label="People categories"]')
  expect(panel.text()).toContain('No categories yet')
  await panel.get('input').setValue('  Newcomers  ')
  post.mockResolvedValueOnce({data:{id:7,name:'Newcomers'}})
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/people/categories',{name:'Newcomers'})
  expect(patch).not.toHaveBeenCalled()
  view.unmount()
})

it('creates and assigns a category without replacing existing assignments', async () => {
  directoryUser('people.view','people.create','people.edit')
  const { view, post, patch } = render()
  await flushPromises()
  await view.get('[aria-label="People"] input').setValue(true)
  await view.findAll('button').find(b=>b.text()==='Assign category')!.trigger('click')
  await flushPromises()
  const panel = view.get('[aria-label="Assign category"]')
  await panel.get('.app-link-btn').trigger('click')
  await panel.get('input').setValue(' visitors ')
  expect(panel.get('[role=alert]').text()).toContain('already exists')
  await panel.get('input').setValue('Hosts')
  post.mockResolvedValueOnce({data:{id:7,name:'Hosts'}})
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(patch).toHaveBeenCalledWith('/people/41',{id:41,categoryIds:[9,7]})
  expect(view.find('.bulk-actions').exists()).toBe(false)
  view.unmount()
})

it('allows assigning existing categories without offering creation to editors', async () => {
  directoryUser('people.view','people.edit')
  const { view, post, patch } = render()
  await flushPromises()
  await view.get('[aria-label="People"] input').setValue(true)
  await view.get('.bulk-actions button').trigger('click')
  await flushPromises()
  const panel = view.get('[aria-label="Assign category"]')
  expect(panel.find('input').exists()).toBe(false)
  await panel.get('select').setValue(3)
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(post).not.toHaveBeenCalled()
  expect(patch).toHaveBeenCalledWith('/people/41',{id:41,categoryIds:[9,3]})
  view.unmount()
})

it('only retries failed profiles and does not recreate the category', async () => {
  directoryUser('people.view','people.create','people.edit')
  const { view, post, patch } = render({empty:true})
  await flushPromises()
  await view.get('.people-results-compact input').setValue(true)
  await view.get('.bulk-actions button').trigger('click')
  await flushPromises()
  const panel = view.get('[aria-label="Assign category"]')
  await panel.get('input').setValue('Volunteers')
  post.mockResolvedValueOnce({data:{id:10,name:'Volunteers'}})
  patch.mockResolvedValueOnce({}).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({})
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(panel.get('[role=alert]').text()).toContain('1 profile')
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledTimes(1)
  expect(patch.mock.calls.map(call => call[0])).toEqual(['/people/41','/people/42','/people/42'])
  view.unmount()
})
