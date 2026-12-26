import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import SlackSettings from './SlackSettings.vue'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn(),put:vi.fn()}))
vi.mock('@/axios',()=>({axios:api}))
vi.mock('vue-router',()=>({useRoute:()=>({query:{}}),useRouter:()=>({})}))
it('lets a member opt out without exposing admin controls',async()=>{
 api.get.mockResolvedValue({data:{workspace:'Demo',manage:false,linked:true,muted:false}})
 api.post.mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 expect(view.text()).toContain('Account verified')
 expect(view.text()).not.toContain('Disconnect')
 await view.get('input').setValue(false)
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/mute',{value:true})
})
it('requires an explicit admin action to start OAuth',async()=>{
 api.get.mockResolvedValue({data:{manage:true}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 expect(view.get('button').text()).toBe('Connect Slack')
 expect(view.text()).not.toContain('Enable Slack delivery')
})

it('requires the admin to select a reviewed match and links only the selected account',async()=>{
 const status={workspace:'Demo',manage:true,linked:false,muted:false,email_matching:true,users:{},accounts:{}}
 api.get.mockReset().mockImplementation(async(path:string)=>{
   if(path.endsWith('/directory'))return {data:{channels:{},members:{}}}
   if(path.endsWith('/email-matches'))return {data:[
     {uid:42,member:'U42',person:'Alex N',slack_name:'Alex',proof:'match-42'},
     {uid:43,member:'U43',person:'Beth Z',slack_name:'Beth',proof:'match-43'},
   ]}
   return {data:status}
 })
 api.post.mockReset().mockResolvedValue({data:{linked:1}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 const button=(label:string)=>view.findAll('button').find(b=>b.text()===label)!
 await flushPromises()
 await button('People').trigger('click')
 await flushPromises()
 expect(api.get).toHaveBeenCalledWith('/integrations/slack/email-matches')
 expect(button('Link selected (0)').attributes('disabled')).toBeDefined()
 expect(api.post).not.toHaveBeenCalled()
 const rows=view.get('[aria-label="Suggested account links"]')
 expect(rows.text()).toContain('Beth')
 await rows.get('input').setValue(true)
 await button('Link selected (1)').trigger('click')
 await flushPromises()
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/email-matches',{proofs:['match-42']})
 expect(view.get('[role="status"]').text()).toBe('Linked 1 account.')
 expect(view.text()).toContain('Send verification')
 view.unmount()
})

it('offers reconnect instead of requesting email addresses when the scope is missing',async()=>{
 api.get.mockReset()
   .mockResolvedValueOnce({data:{workspace:'Demo',manage:true,email_matching:false,users:{},accounts:{}}})
   .mockResolvedValueOnce({data:{channels:{},members:{}}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 await view.findAll('button').find(b=>b.text()==='People')!.trigger('click')
 await flushPromises()
 expect(view.text()).toContain('Reconnect to allow email matching')
 expect(view.text()).not.toContain('Refresh matches')
 expect(api.get).not.toHaveBeenCalledWith('/integrations/slack/email-matches')
 view.unmount()
})

it('reviews a channel mapping and explains whether outside Slack members block delivery',async()=>{
 const status={workspace:'Demo',manage:true,enabled:true,users:{3:'Unlinked Elder'},accounts:{},owners:{'group:4':'Elders'},
   channel_mappings:[{owner:'group:4',channel:'C1',trusted_only:true}],routes:[],fields:{},jobs:[]}
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/directory')
   ? {channels:{C1:'elders'},members:{U2:'Away Elder',U4:'Outside member'}}:status}))
 api.post.mockReset()
   .mockResolvedValueOnce({data:{missing:['U2'],extra:[],unlinked:[3]}})
   .mockResolvedValueOnce({data:{missing:['U2'],extra:['U4'],unlinked:[3]}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 const button=(label:string)=>view.findAll('button').find(b=>b.text()===label)!
 await flushPromises()
 await button('Channel mappings').trigger('click')
 await flushPromises()
 await button('Review membership').trigger('click')
 await flushPromises()
 expect(view.get('[role="status"]').text()).toContain('Missing or unlinked Flocki members do not block delivery.')
 await button('Review membership').trigger('click')
 await flushPromises()
 expect(view.get('[role="status"]').text()).toContain('Outside member')
 expect(view.get('[role="status"]').text()).toContain('Delivery blocked')
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/review-mapping', {
   owner:'group:4',channel:'C1',trusted_only:true,
 })
 view.unmount()
})

const directory={channels:{C1:'elders',C2:'worship'},members:{U2:'Example Elder'}}
const legacyRoute={owner:'group:4',kind:'task',channel:'C1',private:false,recipients:[],trusted_only:null}
const fixture=()=>({
 workspace:'Demo',manage:true,enabled:true,linked:true,muted:false,users:{3:'Example'},
 accounts:{},owners:{'group:4':'Elders','group:5':'Team Lead'},routes:[legacyRoute],
 fields:{2:['name']},jobs:[],
})
type SlackView=ReturnType<typeof renderSlack>
const renderSlack=()=>mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
const press=(view:SlackView,label:string)=>view.findAll('button').find(b=>b.text()===label)!.trigger('click')

it('lists mappings, lets different owners use the same channel, and saves mappings alone',async()=>{
 const first={owner:'group:4',channel:'C1',trusted_only:true}
 const start={...fixture(),channel_mappings:[first]}
 const finish={...fixture(),channel_mappings:[first,{owner:'group:5',channel:'C1',trusted_only:false}]}
 api.get.mockReset().mockResolvedValueOnce({data:start}).mockResolvedValueOnce({data:directory}).mockResolvedValueOnce({data:finish})
 api.put.mockReset()
 api.post.mockReset().mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 await press(view,'Channel mappings')
 await flushPromises()
 expect(view.findAllComponents(RouterLinkStub).map(link=>link.props('to'))).toContainEqual({name:'notification-rules'})
 expect(view.text()).toContain('Existing Slack deliveries are kept for compatibility')
 expect(view.find('[aria-label="Event"]').exists()).toBe(false)
 expect(view.text()).not.toContain('Workflow sharing')
 expect(view.text()).not.toContain('Send separate DMs')
 expect(view.findAll('[aria-label="Channel mapping"]')).toHaveLength(1)
 await press(view,'Add mapping')
 const second=view.findAll('[aria-label="Channel mapping"]')[1]!
 await second.get('[aria-label="Group"]').setValue('group:5')
 await second.get('[aria-label="Slack channel"]').setValue('C1')
 await second.get('input[type="checkbox"]').setValue(false)
 await press(view,'Save mappings')
 await flushPromises()
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/channel-mappings',{
   mappings:[first,{owner:'group:5',channel:'C1',trusted_only:false}],
 })
 expect(api.put).not.toHaveBeenCalled()
 expect(view.get('[role="status"]').text()).toContain('Channel mappings saved')
 view.unmount()
})

it('keeps the legacy routing data intact when switching the connection’s delivery toggle',async()=>{
 const existing={...fixture(),channel_mappings:[{owner:'group:4',channel:'C1',trusted_only:true}]}
 api.get.mockReset().mockResolvedValue({data:existing})
 api.put.mockReset().mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 const toggle=view.findAll('label').find(label=>label.text().includes('Enable Slack delivery'))!.get('input')
 await toggle.setValue(false)
 await press(view,'Save changes')
 await flushPromises()
 expect(api.put).toHaveBeenCalledWith('/integrations/slack',{enabled:false,routes:[legacyRoute],fields:{2:['name']}})
 view.unmount()
})

it('keeps older API deployments read-only for channel mappings and never rewrites legacy rules',async()=>{
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/directory')?directory:fixture()}))
 api.post.mockReset()
 api.put.mockReset()
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 await press(view,'Channel mappings')
 await flushPromises()
 expect(view.text()).toContain('Your existing Slack delivery settings are unchanged')
 expect(view.text()).not.toContain('Add mapping')
 expect(view.text()).not.toContain('Save mappings')
 expect(api.post).not.toHaveBeenCalled()
 expect(api.put).not.toHaveBeenCalled()
 view.unmount()
})

it('offers retry for failed outbox deliveries',async()=>{
 api.get.mockReset().mockResolvedValue({data:{...fixture(),jobs:[{id:'failed-1',kind:'step_notice',status:'failed',created:1000}]}})
 api.post.mockReset().mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 await press(view,'Delivery history')
 expect(view.get('[aria-label="Slack deliveries"]').text()).toContain('Step notification')
 expect(view.get('[aria-label="Slack deliveries"] [data-tone="danger"]').text()).toBe('Failed')
 await press(view,'Retry')
 await flushPromises()
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/retry',{id:'failed-1'})
 view.unmount()
})

it('accepts multiple channels for one group but rejects a duplicate mapping pair',async()=>{
 api.get.mockReset().mockResolvedValueOnce({data:{...fixture(),
   channel_mappings:[{owner:'group:4',channel:'C1',trusted_only:true}]}}).mockResolvedValueOnce({data:directory})
 api.post.mockReset()
 const view=renderSlack()
 await flushPromises()
 await press(view,'Channel mappings')
 await flushPromises()
 await press(view,'Add mapping')
 const second=view.findAll('[aria-label="Channel mapping"]')[1]!
 await second.get('[aria-label="Group"]').setValue('group:4')
 await second.get('[aria-label="Slack channel"]').setValue('C1')
 const save=view.findAll('button').find(b=>b.text()==='Save mappings')!
 expect(save.attributes('disabled')).toBeDefined()
 expect(view.text()).toContain('The same pair can only be added once')
 await second.get('[aria-label="Slack channel"]').setValue('C2')
 expect(save.attributes('disabled')).toBeUndefined()
 expect(api.post).not.toHaveBeenCalled()
 view.unmount()
})

it('identifies and revokes profile-only roster links without a Flocki account', async () => {
  api.get.mockReset().mockImplementation(async (path: string) => ({ data: path.endsWith('/directory') ? directory :
    { ...fixture(), email_matching: true, profile_links: [{ person_id: 17, member: 'U2', person: 'Paige' }] } }))
  api.post.mockReset().mockResolvedValue({ data: null })
  const view = renderSlack()
  await flushPromises()
  await press(view, 'People')
  await flushPromises()
  expect(view.text()).toContain('Paige · Example Elder')
  expect(view.text()).toContain('without a Flocki account')
  await press(view, 'Unlink profile')
  expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/unlink-profile', { person_id: 17 })
})


it('shows a loading skeleton, recovers from a failed status request, and requires an explicit OAuth click', async () => {
  let reject!: (reason: Error) => void
  api.get.mockReset().mockReturnValueOnce(new Promise((_,fail)=>{reject=fail}))
    .mockResolvedValueOnce({data:{manage:true,workspace:null}})
  api.post.mockReset()
  const view=renderSlack()
  expect(view.find('[aria-label="Loading Slack settings"]').exists()).toBe(true)
  reject(new Error('offline'))
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('Could not load Slack settings')
  await press(view,'Try again')
  await flushPromises()
  expect(view.text()).toContain('Connect a Slack workspace')
  expect(view.get('[aria-label="Slack setup progress"]').text()).toContain('Connect workspace')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it('keeps the saved delivery badge accurate until changes are saved', async () => {
  const before={...fixture(),enabled:false}
  api.get.mockReset().mockResolvedValueOnce({data:before}).mockResolvedValueOnce({data:{...fixture(),enabled:true}})
  api.put.mockReset().mockResolvedValue({data:null})
  const view=renderSlack()
  await flushPromises()
  expect(view.get('header [data-tone]').text()).toBe('Paused')
  await view.findAll('label').find(l=>l.text().includes('Enable Slack delivery'))!.get('input').setValue(true)
  expect(view.get('header [data-tone]').text()).toBe('Paused')
  expect(view.text()).toContain('Save changes to apply')
  await press(view,'Save changes')
  await flushPromises()
  expect(view.get('header [data-tone]').text()).toBe('Enabled')
  view.unmount()
})

it('refreshes the directory without losing unsaved channel mapping edits', async () => {
  api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/directory')?directory:
    {...fixture(),channel_mappings:[]}}))
  const view=renderSlack()
  await flushPromises()
  await press(view,'Channel mappings')
  await flushPromises()
  await press(view,'Add mapping')
  await view.get('[aria-label="Channel mapping"] [aria-label="Group"]').setValue('group:5')
  await view.get('[aria-label="Channel mapping"] [aria-label="Slack channel"]').setValue('C2')
  await press(view,'Refresh directory')
  await flushPromises()
  expect((view.get('[aria-label="Channel mapping"] [aria-label="Group"]').element as HTMLSelectElement).value).toBe('group:5')
  expect((view.get('[aria-label="Channel mapping"] [aria-label="Slack channel"]').element as HTMLSelectElement).value).toBe('C2')
  view.unmount()
})

it('filters recent delivery history without sending or retrying anything', async () => {
  api.get.mockReset().mockResolvedValue({data:{...fixture(),jobs:[
    {id:'a',kind:'plan',status:'sent',created:1000},{id:'b',kind:'task',status:'blocked',created:2000}
  ]}})
  api.post.mockReset()
  const view=renderSlack()
  await flushPromises()
  await press(view,'Delivery history')
  await view.get('#slack-delivery-filter').setValue('blocked')
  const list=view.get('[aria-label="Slack deliveries"]')
  expect(list.text()).toContain('People Flow task')
  expect(list.text()).not.toContain('Service plan')
  await view.get('#slack-delivery-filter').setValue('failed')
  expect(view.text()).toContain('No deliveries match this filter.')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it('automatically suggests matches and explicitly approves a batch without manual codes', async()=>{
 const data=Array.from({length:53},(_,i)=>({person_id:i+1,member:'U'+i,person:'Person '+i,slack_name:'Slack '+i,proof:'proof-'+i}))
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/email-matches')?data:path.endsWith('/directory')?directory:{...fixture(),email_matching:true}}))
 api.post.mockReset().mockResolvedValue({data:{linked:50}})
 const view=renderSlack()
 await flushPromises()
 await press(view,'People')
 await flushPromises()
 expect(view.text()).toContain('53 matches found')
 expect(view.findAll('[aria-label="Suggested account links"] input')).toHaveLength(50)
 expect(api.post).not.toHaveBeenCalled()
 await press(view,'Select first 50')
 expect(view.text()).toContain('50 selected for approval')
 expect(api.post).not.toHaveBeenCalled()
 await press(view,'Link selected (50)')
 await flushPromises()
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/email-matches',{proofs:data.slice(0,50).map(m=>m.proof)})
 expect(view.text()).toContain('3 matches found')
 expect(view.findAll('[aria-label="Suggested account links"] input')).toHaveLength(3)
 expect(view.text()).toContain('0 selected for approval')
 await press(view,'Select all matches')
 expect(view.text()).toContain('3 selected for approval')
 await press(view,'Clear selection')
 expect(view.text()).toContain('0 selected for approval')
 view.unmount()
})

it('recovers from email lookup failure and never links before approval',async()=>{
 let calls=0
 api.get.mockReset().mockImplementation(async(path:string)=>{
   if(path.endsWith('/email-matches')){
      if(++calls===1)throw new Error('Slack offline')
      return {data:[{uid:42,member:'U42',person:'Alex',slack_name:'Alex S',proof:'match-42'}]}
   }
   return {data:path.endsWith('/directory')?directory:{...fixture(),email_matching:true}}
 })
 api.post.mockReset()
 const view=renderSlack()
 await flushPromises()
 await press(view,'People')
 await flushPromises()
 expect(view.get('[role="alert"]').text()).toContain('Could not load email matches')
 await press(view,'Refresh matches')
 await flushPromises()
 expect(view.text()).toContain('1 match found')
 expect(api.post).not.toHaveBeenCalled()
 view.unmount()
})

it('shows a linked People profile once even when a Flocki login exists',async()=>{
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/email-matches')?[]:path.endsWith('/directory')?directory:{
   ...fixture(),email_matching:true,accounts:{3:'U2'},profile_links:[{person_id:44,person:'Paige',member:'U2',account_uid:3,valid:true}],
 }}))
 const view=renderSlack()
 await flushPromises()
 await press(view,'People')
 await flushPromises()
 const links=view.get('[aria-label="Linked Slack people"]')
 expect(links.findAll('li')).toHaveLength(1)
 expect(links.text()).toContain('Paige')
 expect(links.text()).toContain('Account notifications and roster invitations')
 view.unmount()
})
