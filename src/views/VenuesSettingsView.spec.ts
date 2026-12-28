import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { setAccessIdentity, type AccessIdentity } from '@/accessSession'
import { axios } from '@/axios'
import VenuesSettingsView from './VenuesSettingsView.vue'
import VenueEditor from '@/components/venues/VenueEditor.vue'

const options = {
  global: {
    stubs: {
      Dialog: {
        props: { show: Boolean },
        template:
          '<form v-if="show" @submit.prevent="$emit(\'submit\')"><slot /><slot name="controls" /></form>',
      },
    },
  },
}
function login(grants: string[]) {
  setAccessIdentity({
    user: { id: 1 },
    roles: [],
    superadmin: false,
    grants: grants.map((permission) => ({ permission, scope: 'global' })),
  } as AccessIdentity)
}
afterEach(() => {
  setAccessIdentity(null)
  vi.restoreAllMocks()
})

it('links a home without storing a separate copy of its address', async () => {
  login(['church.edit', 'addresses.view'])
  vi.spyOn(axios, 'get').mockImplementation((url: string) =>
    Promise.resolve({
      data: url === '/venues' ? [] : [{ id: 6, name: 'Sam Example', address: '7 Demo Street, Example City' }],
    }),
  )
  const post = vi
    .spyOn(axios, 'post')
    .mockResolvedValue({ data: { id: 2, name: 'The Example home', addressSource: 'person' } })
  const view = mount(VenuesSettingsView, options)
  await flushPromises()
  await view
    .findAll('button')
    .find((b) => b.text() === 'Add venue')!
    .trigger('click')
  await view.get('select').setValue('person')
  await view.get('input[type="search"]').setValue('Sam')
  await vi.waitFor(() => expect(view.text()).toContain('Sam Example'))
  await view
    .findAll('button')
    .find((b) => b.text().includes('Sam Example'))!
    .trigger('click')
  await flushPromises()
  expect(view.text()).toContain('7 Demo Street, Example City')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith(
    '/venues',
    {
      name: 'Sam Example’s home',
      addressSource: 'person',
      address: null,
      personId: 6,
    },
    { params: {} },
  )
})
it('does not offer home selection without address access or allow editing built-ins', async () => {
  login(['church.edit'])
  vi.spyOn(axios, 'get').mockResolvedValue({
    data: [
      { id: 0, name: 'Church', addressSource: 'church' },
      { id: -1, name: 'Online', addressSource: 'online' },
    ],
  })
  const view = mount(VenuesSettingsView, options)
  await flushPromises()
  expect(view.findAll('[aria-label^="Edit "]')).toHaveLength(0)
  await view
    .findAll('button')
    .find((b) => b.text() === 'Add venue')!
    .trigger('click')
  expect(view.find('option[value="person"]').exists()).toBe(false)
})

it('creates a venue directly for the group and retries an optional picture without creating twice', async () => {
  login(['groups.edit'])
  const venue = { id: 18, name: 'Community hall', addressSource: 'manual' }
  const post = vi
    .spyOn(axios, 'post')
    .mockResolvedValueOnce({ data: venue })
    .mockRejectedValueOnce(new Error('temporary upload failure'))
    .mockResolvedValueOnce({ data: { ...venue, hasImage: true } })
  const view = mount(VenueEditor, { ...options, props: { groupId: 7 } })
  await view.get('input[placeholder="e.g. The Nkosi home"]').setValue('Community hall')
  await view.get('textarea').setValue('41 Sample Road')
  const file = new File(['example'], 'hall.png', { type: 'image/png' })
  const input = view.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('Venue saved, but the picture did not upload')
  expect(view.emitted('saved')).toBeUndefined()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(post.mock.calls.map(([path]) => path)).toEqual(['/venues', '/venues/18/image', '/venues/18/image'])
  expect(post.mock.calls[0]?.[2]).toEqual({ params: { group_id: 7 } })
  expect((post.mock.calls[1]?.[1] as FormData).get('file')).toEqual(file)
  expect(view.emitted('saved')).toEqual([[{ ...venue, hasImage: true }]])
})

it('filters venue addresses without exposing edit controls to viewers', async () => {
  login(['church.view'])
  vi.spyOn(axios, 'get').mockResolvedValue({ data: [
    { id: 1, name: 'Hall', address: '11 Acacia Road', addressSource: 'manual' },
    { id: 2, name: 'Home', addressSource: 'person' },
  ] })
  const view = mount(VenuesSettingsView, options)
  await flushPromises()
  expect(view.text()).toContain('Address restricted')
  await view.get('[aria-label="Search venues"]').setValue('ACACIA')
  expect(view.text()).toContain('Hall')
  expect(view.text()).not.toContain('Home')
  expect(view.find('[aria-label^="Edit "]').exists()).toBe(false)
  view.unmount()
})
