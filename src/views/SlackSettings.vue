<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { axios } from '@/axios'
import { useRouter, useRoute } from 'vue-router'
type Names = Record<string,string>
type LegacyRule = { owner:string; kind:string; channel:string; private:boolean; recipients:number[]; trusted_only?:boolean | null }
type ChannelMapping = { owner:string; channel:string; trusted_only:boolean }
type EmailMatch = { uid?:number; person_id?:number; member:string; person:string; slack_name:string; proof:string }
type Status = { manage:boolean; email_matching?:boolean; workspace?:string; muted:boolean; linked:boolean; enabled:boolean
  users: Names; owners: Names; accounts: Names; routes: LegacyRule[]; fields:Record<string,string[]>
  profile_links?: {person_id:number; person:string; member:string}[]
  channel_mappings?: ChannelMapping[]
  jobs:{ id:string; kind:string; created:number; status:string }[] }
const url='/integrations/slack'
const state=ref<Status>(), directory=ref<{channels:Names;members:Names}>({channels:{},members:{}})
const tab=ref('Connection'), busy=ref(false), note=ref(''), uid=ref(''), member=ref(''), code=ref(''), channel=ref('')
const matches=ref<EmailMatch[] | null>(null), selectedProofs=ref<string[]>([])
const route=useRoute(), router=useRouter()
const mappingsSupported=computed(()=>Array.isArray(state.value?.channel_mappings))
const mappingsValid=computed(()=>{
  const mappings=state.value?.channel_mappings
  return !!mappings && mappings.every(m=>m.owner && m.channel)
    && new Set(mappings.map(m=>JSON.stringify([m.owner,m.channel]))).size===mappings.length
})
async function load(){
  const {data}=await axios.get<Status>(url)
  state.value=data
}
function addMapping(){
  state.value?.channel_mappings?.push({owner:'',channel:'',trusted_only:true})
}
function saveMappings(){
  if(!mappingsSupported.value || !mappingsValid.value) return
  void run('channel-mappings',{mappings:state.value!.channel_mappings!.map(m=>({
    owner:m.owner,channel:m.channel,trusted_only:m.trusted_only,
  }))})
}
async function run(op:string, payload:object={}){
  if(busy.value) return
  busy.value=true
  note.value=''
  try {
    if(op==='load'){await load();return}
    if(op==='disconnect' && !confirm('Disconnect Slack and invalidate existing links?'))return
    if(op==='save'){
      const {enabled,routes,fields}=state.value!
      await axios.put(url,{enabled,routes,fields})
    } else {
      const {data}=await axios.post(url+'/settings/'+op,payload)
      if(op==='connect' || op==='reconnect'){sessionStorage.setItem('slack-state',new URL(data).searchParams.get('state')!);location.assign(data);return}
      if(op==='review-mapping'){
        const labels={missing:'Eligible but not in channel',extra:'Channel members outside the eligible audience',unlinked:'Eligible but not linked to Slack'}
        note.value=(Object.keys(labels) as (keyof typeof labels)[]).map(k=>labels[k]+' · '+(data[k].map((id:string)=>
          k==='unlinked'?state.value?.users[id]||id:directory.value.members[id]||id).join(', ')||'none')).join(' / ')
        if(data.extra.length){
          note.value+=' / '+((payload as ChannelMapping).trusted_only
            ? 'Delivery blocked: this mapping only allows trusted channel members.'
            : 'This mapping allows outside channel members.')
        }else{
          note.value+=' / No outside channel members. Missing or unlinked Flocki members do not block delivery.'
        }
        return
      }
      if(op==='test'){note.value='Test message sent.';return}
    }
    await load()
    note.value=op==='link'?'Verification code sent by Slack DM.':op==='channel-mappings'?'Channel mappings saved.':'Saved.'
    code.value=''
  } catch(e:unknown){
    const detail=(e as {response?:{data?:{detail?:string}}}).response?.data?.detail
    note.value=typeof detail==='string'?detail:'Could not complete this request. Check the connection and retry.'
  } finally {busy.value=false}
}
function resetMatches(){
  matches.value=null
  selectedProofs.value=[]
}
async function reviewEmailMatches(){
  if(busy.value)return
  busy.value=true
  note.value=''
  resetMatches()
  try {matches.value=(await axios.get<EmailMatch[]>(url+'/email-matches')).data}
  catch {note.value='Could not load email matches. Check the Slack connection and try again.'}
  finally {busy.value=false}
}
async function linkEmailMatches(){
  if(busy.value || !selectedProofs.value.length || selectedProofs.value.length>50)return
  busy.value=true
  note.value=''
  try {
    const profiles=matches.value?.some(m=>m.person_id && selectedProofs.value.includes(m.proof))
    const {data}=await axios.post<{linked:number}>(url+'/email-matches',{proofs:selectedProofs.value})
    resetMatches()
    note.value=profiles ? 'Linked selected Slack members.' : `Linked ${data.linked} ${data.linked===1?'account':'accounts'}.`
    await load().catch(()=>{note.value+=' Refresh to see the updated list.'})
  }catch{
    resetMatches()
    note.value='Could not link those accounts. Reload and review the matches again.'
  }finally{busy.value=false}
}
async function open(name:string){
  tab.value=name
  note.value=''
  if(['Delivery history','Connection'].includes(name))return
  try {directory.value=(await axios.get(url+'/directory')).data}
  catch {note.value='Slack directory unavailable. Check permissions and reconnect.'}
}
onMounted(async()=>{
  const {code,state:nonce}=route.query
  if(code && nonce && sessionStorage.getItem('slack-state')===nonce){
    sessionStorage.removeItem('slack-state')
    await router.replace({query:{}})
    await run('authorize',{code,state:nonce})
  }else await run('load')
})
</script>
<template>
<main class="slack">
  <small>Settings / <RouterLink :to="{ name: 'integrations' }" class="text-sky-700 hover:underline">Integrations</RouterLink></small>
  <h1>Slack</h1>
  <p role="status" v-if="note || busy">{{ busy ? 'Working…' : note }}</p>
  <template v-if="state">
    <header><strong>{{ state.workspace || 'No workspace connected' }}</strong>
      <span v-if="state.manage && state.workspace">{{ state.enabled?'Enabled':'Paused' }}</span>
    </header>
    <nav v-if="state.manage && state.workspace">
      <button v-for="name in ['Connection','Users','Channel mappings','Delivery history']" :key="name"
        :aria-pressed="tab===name" @click="open(name)">{{ name }}</button>
    </nav>
    <fieldset :disabled="busy">
      <section v-if="tab==='Connection'">
        <button v-if="state.manage && !state.workspace" class="primary" @click="run('connect')">Connect Slack</button>
        <template v-if="state.workspace">
          <h2>My notifications</h2>
          <label><input type="checkbox" :checked="!state.muted" @change="run('mute',{value:!state.muted})"> Receive Slack direct messages</label>
          <p v-if="state.linked">Account verified</p>
          <div v-else><input v-model="code" placeholder="Code from your Slack DM"><button :disabled="!code" @click="run('verify',{code})">Verify account</button></div>
          <template v-if="state.manage">
            <h2>Church delivery</h2>
            <label><input type="checkbox" v-model="state.enabled"> Enable Slack delivery</label>
            <button class="primary" @click="run('save')">Save changes</button>
            <button @click="run('disconnect')">Disconnect</button>
          </template>
        </template>
      </section>
      <section v-if="tab==='Users'">
        <div v-if="state.email_matching !== undefined" class="email-matching">
          <h2>Match by email</h2>
          <p>Review exact, one-to-one email matches. People without a Flocki account can receive roster invitations by Slack DM. Linking a profile does not create an account.</p>
          <button v-if="!state.email_matching" type="button" @click="run('reconnect')">Reconnect to allow email matching</button>
          <button v-else type="button" @click="reviewEmailMatches">Find email matches</button>
          <template v-if="matches">
            <p v-if="!matches.length">No unlinked, one-to-one matches found.</p>
            <ul v-else aria-label="Suggested account links">
              <li v-for="match in matches" :key="match.proof">
                <label>
                  <input type="checkbox" :value="match.proof" v-model="selectedProofs">
                  <span>{{match.person}}<small v-if="match.person_id"> · Roster invitations only</small> <span aria-hidden="true">↔</span> Slack: {{match.slack_name}}</span>
                </label>
              </li>
            </ul>
            <p v-if="selectedProofs.length>50">Select at most 50 accounts at a time.</p>
            <button v-if="matches.length" type="button" class="primary" :disabled="!selectedProofs.length || selectedProofs.length>50" @click="linkEmailMatches">Link selected ({{selectedProofs.length}})</button>
          </template>
        </div>
        <template v-if="state.profile_links?.length">
          <h2>Linked People profiles</h2>
          <ul>
            <li v-for="link in state.profile_links" :key="link.person_id">
              {{link.person}} · {{directory.members[link.member] || link.member}}
              <button type="button" @click="run('unlink-profile',{person_id:link.person_id})">Unlink profile</button>
            </li>
          </ul>
        </template>
        <h2>Link with a code</h2>
        <p>Each person confirms the code from Slack in their own settings within ten minutes.</p>
        <select aria-label="Flocki user" v-model="uid"><option value="">Choose Flocki user</option>
          <option v-for="(name,id) in state.users" :key="id" :value="id">{{ name }} {{ state.accounts[id]?' · Verified':'' }}</option></select>
        <select aria-label="Slack member" v-model="member"><option value="">Choose Slack member</option>
          <option v-for="(name,id) in directory.members" :key="id" :value="id">{{name}} · {{id}}</option></select>
        <button :disabled="!uid || !member" @click="run('link',{uid,member})">Send verification</button>
        <button :disabled="!uid" @click="run('unlink',{uid})">Unlink</button>
      </section>
      <section v-if="tab==='Channel mappings'">
        <h2>Test delivery</h2>
        <select aria-label="Test destination" v-model="channel"><option value="">Choose a channel</option>
          <option v-for="(name,id) in directory.channels" :key="id" :value="id">#{{name}}</option></select>
        <button :disabled="!channel" @click="run('test',{channel})">Send test</button>
        <h2>Channel mappings</h2>
        <p>Map Flocki groups to Slack channels. Mappings only choose where notifications can go.
          Use <RouterLink :to="{ name: 'notification-rules' }" class="text-sky-700 underline">Notification rules</RouterLink>
          to decide when they are sent.</p>
        <p class="text-sm">Existing Slack deliveries are kept for compatibility. Invite the Flocki app to channels before using them.</p>
        <p v-if="!mappingsSupported" class="rounded-lg bg-slate-50 p-3 text-sm">
          Channel mappings are not available from this API yet. Your existing Slack delivery settings are unchanged.
        </p>
        <template v-else>
          <p v-if="!state.channel_mappings?.length" class="rounded-lg bg-slate-50 p-3 text-sm">No channel mappings yet.</p>
          <article v-for="(mapping,i) in state.channel_mappings" :key="i" aria-label="Channel mapping">
            <select v-model="mapping.owner" aria-label="Group"><option value="">Choose group</option>
              <option v-if="mapping.owner && !state.owners[mapping.owner]" :value="mapping.owner">Unavailable group</option>
              <option v-for="(name,id) in state.owners" :key="id" :value="id">{{name}}</option>
            </select>
            <select v-model="mapping.channel" aria-label="Slack channel"><option value="">Choose channel</option>
              <option v-if="mapping.channel && !directory.channels[mapping.channel]" :value="mapping.channel">Unavailable channel</option>
              <option v-for="(name,id) in directory.channels" :key="id" :value="id">#{{name}}</option>
            </select>
            <label><input type="checkbox" v-model="mapping.trusted_only"> Only send to trusted channel members</label>
            <p v-if="!mapping.trusted_only" class="text-sm">This mapping allows outside channel members.</p>
            <button type="button" :disabled="!mapping.channel || !mapping.owner" @click="run('review-mapping',mapping)">Review membership</button>
            <button type="button" @click="state.channel_mappings?.splice(i,1)">Remove mapping</button>
          </article>
          <p v-if="state.channel_mappings?.length && !mappingsValid" class="text-sm">
            Choose a group and channel for each mapping. The same pair can only be added once.
          </p>
          <button type="button" @click="addMapping">Add mapping</button>
          <button type="button" class="primary" :disabled="!mappingsValid" @click="saveMappings">Save mappings</button>
        </template>
      </section>
      <section v-if="tab==='Delivery history'">
        <button @click="run('load')">Refresh</button>
        <article v-for="j in state.jobs" :key="j.id">{{new Date(j.created * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}} · {{j.kind==='step_notice' ? 'Step notification' : j.kind}} · {{j.status}}
          <button v-if="['blocked','pending','failed'].includes(j.status)" @click="run('retry',{id:j.id})">Retry</button>
        </article>
      </section>
    </fieldset>
  </template>
</main>
</template>
<style scoped>
.email-matching{border:1px solid #dbe4ec;border-radius:.75rem;padding:1rem;margin-bottom:1.25rem}
.email-matching li{margin:.35rem 0;overflow-wrap:anywhere}
.slack{max-width:52rem;margin:auto;padding:1.4rem;color:#1e293b}
h1{font-size:1.8rem;font-weight:700}h2{font-weight:650;margin-top:1.4rem}
header,nav,article,section{display:flex;flex-wrap:wrap;align-items:center;gap:.8rem;padding:1rem 0}
header,article{border-bottom:1px solid #dce3ed;width:100%}header{justify-content:space-between}
p,h2,label{width:100%}p,small{color:#475569}fieldset{min-width:0}
button,select,input:not([type=checkbox]){padding:.55rem .8rem;border:1px solid #cbd5e1;border-radius:.5rem;max-width:100%;background:white}
button.primary,button[aria-pressed=true]{background:#075985;color:white}
button:disabled{opacity:.55}select[multiple]{width:100%}
</style>
