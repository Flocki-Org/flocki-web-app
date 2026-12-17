import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import SlackSettings from './SlackSettings.vue'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn(),put:vi.fn()}))
vi.mock('@/axios',()=>({axios:api}))
vi.mock('vue-router',()=>({useRoute:()=>({query:{}}),useRouter:()=>({})}))
it('lets a member opt out without exposing admin controls',async()=>{
 api.get.mockResolvedValue({data:{workspace:'Demo',manage:false,linked:true,muted:false}})
 api.post.mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 await flushPromises()
 expect(view.text()).toContain('Account verified')
 expect(view.text()).not.toContain('Disconnect')
 await view.get('input').setValue(false)
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/mute',{value:true})
})
it('requires an explicit admin action to start OAuth',async()=>{
 api.get.mockResolvedValue({data:{manage:true}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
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
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 const button=(label:string)=>view.findAll('button').find(b=>b.text()===label)!
 await flushPromises()
 await button('Users').trigger('click')
 await flushPromises()
 expect(api.get).not.toHaveBeenCalledWith('/integrations/slack/email-matches')
 await button('Find email matches').trigger('click')
 await flushPromises()
 expect(button('Link selected (0)').attributes('disabled')).toBeDefined()
 expect(api.post).not.toHaveBeenCalled()
 const rows=view.get('[aria-label="Suggested account links"]')
 expect(rows.text()).toContain('Slack: Beth')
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
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 await flushPromises()
 await view.findAll('button').find(b=>b.text()==='Users')!.trigger('click')
 await flushPromises()
 expect(view.text()).toContain('Reconnect to allow email matching')
 expect(view.text()).not.toContain('Find email matches')
 expect(api.get).not.toHaveBeenCalledWith('/integrations/slack/email-matches')
 view.unmount()
})

it('explains that missing assignees are fine but outside Slack members block delivery',async()=>{
 const status={workspace:'Demo',manage:true,enabled:true,users:{3:'Unlinked Elder'},accounts:{},owners:{'group:4':'Elders'},
   routes:[{owner:'group:4',kind:'task',channel:'C1',private:false,recipients:[]}],fields:{},flows:{},jobs:[]}
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/directory')
   ? {channels:{C1:'elders'},members:{U2:'Away Elder',U4:'Outside member'}}:status}))
 api.post.mockReset()
   .mockResolvedValueOnce({data:{missing:['U2'],extra:[],unlinked:[3]}})
   .mockResolvedValueOnce({data:{missing:['U2'],extra:['U4'],unlinked:[3]}})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 const button=(label:string)=>view.findAll('button').find(b=>b.text()===label)!
 await flushPromises()
 await button('Groups & roles').trigger('click')
 await flushPromises()
 await button('Review membership').trigger('click')
 await flushPromises()
 expect(view.get('[role="status"]').text()).toContain('Missing or unlinked Flocki assignees do not block delivery.')
 await button('Review membership').trigger('click')
 await flushPromises()
 expect(view.get('[role="status"]').text()).toContain('Outside member')
 expect(view.get('[role="status"]').text()).toContain('Delivery blocked')
 view.unmount()
})


it('keeps existing membership defaults and saves an explicit override per rule',async()=>{
 const status={workspace:'Demo',manage:true,enabled:true,users:{},accounts:{},owners:{},
   routes:[{owner:'group:4',kind:'task',channel:'C1',private:false,recipients:[]},
           {owner:'group:5',kind:'plan',channel:'C2',private:false,recipients:[]}],fields:{},flows:{},jobs:[]}
 api.get.mockReset().mockImplementation(async(path:string)=>({data:path.endsWith('/directory')
   ? {channels:{C1:'elders',C2:'worship'},members:{}}:status}))
 api.put.mockReset().mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 const click=(label:string)=>view.findAll('button').find(b=>b.text()===label)!.trigger('click')
 await flushPromises()
 await click('Groups & roles')
 await flushPromises()
 const checkboxes=view.findAll('label').filter(label=>label.text().includes('Only send to trusted'))
   .map(label=>label.get('input'))
 expect((checkboxes[0]!.element as HTMLInputElement).checked).toBe(true)
 expect((checkboxes[1]!.element as HTMLInputElement).checked).toBe(false)
 await checkboxes[0]!.setValue(false)
 expect(view.text()).toContain('People Flow posts include only a generic notice')
 await checkboxes[1]!.setValue(true)
 await click('Save rules')
 await flushPromises()
 expect(api.put).toHaveBeenCalledWith('/integrations/slack',expect.objectContaining({routes:[
   expect.objectContaining({kind:'task',trusted_only:false}),
   expect.objectContaining({kind:'plan',trusted_only:true})]}))
 view.unmount()
})

it('allows a failed outbox job to be retried from Delivery history', async()=>{
 api.get.mockReset().mockResolvedValue({data:{workspace:'Demo',manage:true,enabled:true,users:{},
   accounts:{},owners:{},routes:[],fields:{},flows:{},jobs:[{id:'job-1',kind:'step_notice',created:1000,status:'failed'}]}})
 api.post.mockReset().mockResolvedValue({data:null})
 const view=mount(SlackSettings,{global:{stubs:{RouterLink:true}}})
 const click=(label:string)=>view.findAll('button').find(b=>b.text()===label)!.trigger('click')
 await flushPromises()
 await click('Delivery history')
 expect(view.text()).toContain('Step notification · failed')
 await click('Retry')
 await flushPromises()
 expect(api.post).toHaveBeenCalledWith('/integrations/slack/settings/retry',{id:'job-1'})
 view.unmount()
})
