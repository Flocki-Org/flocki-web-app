import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import SlackSettings from './SlackSettings.vue'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}))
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
