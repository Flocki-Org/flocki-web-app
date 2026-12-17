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
