import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { setAccessIdentity } from '@/accessSession'
import HouseholdListView from './HouseholdListView.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({push}) }))
afterEach(() => { setAccessIdentity(null); vi.clearAllMocks() })
const leader = {id:4,firstName:'Ann',lastName:'Dube'}
const member = {id:5,firstName:'Max',lastName:'Jones'}
function render(admin=true) {
  setAccessIdentity({user:{id:1,email:'test@example.org',firstName:'A',lastName:'B'},grants:[],roles:[],superadmin:admin})
  const get = vi.fn().mockResolvedValue({data:{page:1,total:1,items:[
    {id:2,name:'Oak House',leader,people:[leader,member],address:{suburb:'Halfway House',city:'Midrand'}},
  ]}})
  const post = vi.fn()
  const view = mount(HouseholdListView,{ global:{
    provide:{axios:{get,post}},
    stubs:{RouterLink:RouterLinkStub,PersonSearch:true,AddressEntry:true,
      Dialog:{template:'<form @submit.prevent="$emit(\'submit\')"><slot/><slot name="controls"/></form>'}},
  }})
  return {view,get,post}
}

it('searches across the directory and clears combined filters', async () => {
  const {view,get} = render()
  await flushPromises()
  expect(view.text()).toContain('Oak House')
  expect(view.text()).toContain('Halfway House, Midrand')
  await view.get('input[type=search]').setValue('  Max  ')
  await view.get('select').setValue('5')
  expect(get).toHaveBeenLastCalledWith('/households',{params:{page:1,page_size:10,member_count:5,search:'Max'}})
  await view.get('form .app-link-btn').trigger('click')
  expect(get).toHaveBeenLastCalledWith('/households',{params:{page:1,page_size:10}})
})

it('keeps restricted addresses and profile links hidden even after expanding members', async () => {
  const {view} = render(false)
  await flushPromises()
  await view.get('.members').trigger('click')
  expect(view.text()).toContain('Max Jones')
  expect(view.text()).not.toContain('Midrand')
  expect(view.find('.roster a').exists()).toBe(false)
  expect(view.find('header button').exists()).toBe(false)
})

it('uses only the final leader, keeps the draft on failure and reuses the saved address', async () => {
  const {view,post} = render()
  await flushPromises()
  await view.get('header button').trigger('click')
  view.getComponent({name:'PersonSearch'}).vm.$emit('select',leader)
  await flushPromises()
  await view.get('.selected button').trigger('click')
  view.getComponent({name:'PersonSearch'}).vm.$emit('select',member)
  view.getComponent({name:'AddressEntry'}).vm.$emit('update:modelValue',{city:'Midrand',country:'South Africa'})
  await flushPromises()
  post.mockResolvedValueOnce({data:{id:10}}).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({data:{id:17}})
  await view.findAll('form')[1].trigger('submit')
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('Could not create')
  await view.findAll('form')[1].trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledTimes(3)
  expect(post).toHaveBeenLastCalledWith('/households',{leader_id:5,people_ids:[5],address_id:10,name:null})
  expect(push).toHaveBeenCalledWith({name:'household',params:{id:17}})
})
