import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import SlackPersonLink from './SlackPersonLink.vue'
const base='/integrations/slack/people/21'
const unlinked={person_id:21,can_manage:true,connected:true,workspace:'City Church',email_matching:true,has_email:true,state:'unlinked'}
it('reviews only one suggested match, approves explicitly, and refreshes the linked status', async()=>{
 let linked=false
 const get=vi.fn(async(path:string)=>({data:path.endsWith('/email-match')?{match:{person_id:21,slack_name:'Pat Example',proof:'reviewed'}}:{...unlinked,state:linked?'linked':'unlinked',member:linked?'U21':null}}))
 const post=vi.fn(async()=>{linked=true;return {data:{linked:1}}})
 const view=mount(SlackPersonLink,{props:{personId:21},global:{provide:{axios:{get,post}},stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 expect(get).toHaveBeenCalledTimes(1)
 await view.findAll('button').find(b=>b.text()==='Find email match')!.trigger('click')
 await flushPromises()
 expect(view.text()).toContain('Pat Example')
 expect(post).not.toHaveBeenCalled()
 await view.findAll('button').find(b=>b.text()==='Link Slack account')!.trigger('click')
 await flushPromises()
 expect(post).toHaveBeenCalledWith(base+'/email-match',{proof:'reviewed'})
 expect(view.text()).toContain('Slack account linked.')
 expect(view.text()).toContain('U21')
 expect(view.text()).not.toContain('Link Slack account')
})
it('does not expose the email-matching action for self-service/read-only users',async()=>{
 const get=vi.fn().mockResolvedValue({data:{...unlinked,can_manage:false}})
 const view=mount(SlackPersonLink,{props:{personId:21},global:{provide:{axios:{get}},stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 expect(view.text()).toContain('Ask a church administrator')
 expect(view.text()).not.toContain('Find email match')
 expect(get).toHaveBeenCalledWith(base)
})
it('refuses a wrong-person suggestion and shows a useful no-match state',async()=>{
 const get=vi.fn(async(path:string)=>({data:path.endsWith('/email-match')?{match:{person_id:22,slack_name:'Other Person',proof:'wrong'}}:unlinked}))
 const post=vi.fn()
 const view=mount(SlackPersonLink,{props:{personId:21},global:{provide:{axios:{get,post}},stubs:{RouterLink:RouterLinkStub}}})
 await flushPromises()
 await view.findAll('button').find(b=>b.text()==='Find email match')!.trigger('click')
 await flushPromises()
 expect(view.text()).toContain('No unique, unlinked email match')
 expect(view.text()).not.toContain('Other Person')
 expect(post).not.toHaveBeenCalled()
})
