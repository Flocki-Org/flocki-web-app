<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import slackMark from '@/assets/slack-mark.svg'
import { axios } from '@/axios'
import { useRouter, useRoute } from 'vue-router'
type Names = Record<string,string>
type LegacyRule = { owner:string; kind:string; channel:string; private:boolean; recipients:number[]; trusted_only?:boolean | null }
type ChannelMapping = { owner:string; channel:string; trusted_only:boolean }
type EmailMatch = { uid?:number; person_id?:number; member:string; person:string; slack_name:string; proof:string }
type Tab = 'Connection' | 'People' | 'Channel mappings' | 'Delivery history'
type Status = { manage:boolean; email_matching?:boolean; workspace?:string; muted:boolean; linked:boolean; enabled:boolean
  users: Names; owners: Names; accounts: Names; routes: LegacyRule[]; fields:Record<string,string[]>
  profile_links?: {person_id:number; person:string; member:string; account_uid?:number|null; valid?:boolean}[]
  channel_mappings?: ChannelMapping[]
  jobs:{ id:string; kind:string; created:number; status:string }[] }
const url='/integrations/slack'
const state=ref<Status>(), directory=ref<{channels:Names;members:Names}>({channels:{},members:{}})
const tab=ref<Tab>('Connection'), busy=ref(false), note=ref(''), uid=ref(''), member=ref(''), code=ref(''), channel=ref('')
const noteTone=ref<'success'|'danger'|'warning'|'neutral'>('success')
const loading=ref(true), loadError=ref(''), directoryLoading=ref(false), directoryError=ref('')
const savedEnabled=ref(false), savedMappingCount=ref(0), deliveryFilter=ref('')
const tabs: Tab[]=['Connection','People','Channel mappings','Delivery history']
const connectionLabel=computed(()=>!state.value?.workspace?'Disconnected':!state.value.manage?'Connected':savedEnabled.value?'Enabled':'Paused')
const connectionTone=computed(()=>!state.value?.workspace?'neutral':!state.value.manage||savedEnabled.value?'success':'warning')
const linkedCount=computed(()=>Object.keys(state.value?.accounts ?? {}).length)
const profileAccountIds=computed(()=>new Set((state.value?.profile_links??[]).filter(p=>p.account_uid!=null).map(p=>String(p.account_uid))))
const legacyAccounts=computed(()=>Object.fromEntries(Object.entries(state.value?.accounts??{}).filter(([id])=>!profileAccountIds.value.has(id))))
const linkedPeopleCount=computed(()=>Object.keys(legacyAccounts.value).length+(state.value?.profile_links?.filter(p=>p.valid!==false).length??0))
const mappingCount=computed(()=>savedMappingCount.value)
const setupSteps=computed(()=>[
  {get label() { return tr('Connect workspace') },done:!!state.value?.workspace},
  {get label() { return tr('Enable delivery') },done:savedEnabled.value},
  {get label() { return tr('Link people or channels (optional)') },done:linkedCount.value>0 || mappingCount.value>0 || !!state.value?.profile_links?.length},
])
const jobs=computed(()=>(state.value?.jobs ?? []).filter(j=>!deliveryFilter.value || j.status===deliveryFilter.value))
const deliveryLabels:Record<string,string>={step_notice:'Step notification',task:'People Flow task',plan:'Service plan',comment:'Task comment'}
const statusLabel=(status:string)=>status ? status[0]!.toUpperCase()+status.slice(1).replaceAll('_',' ') : 'Unknown'
const statusTone=(status:string)=>status==='sent'?'success':['blocked','failed'].includes(status)?'danger':status==='pending'?'warning':'neutral'
function formatWhen(created:number){
  const date=new Date(created*1000)
  return Number.isNaN(date.getTime())?'Unknown date':date.toLocaleString(formatLocale.value,{dateStyle:'medium',timeStyle:'short'})
}
const matches=ref<EmailMatch[] | null>(null), selectedProofs=ref<string[]>([])
const matchError=ref(''), matching=ref(false)
const matchBatchSize=50
const reviewBatch=computed(()=>(matches.value ?? []).slice(0,matchBatchSize))
const allBatchSelected=computed(()=>reviewBatch.value.length>0 && reviewBatch.value.every(m=>selectedProofs.value.includes(m.proof)))
function toggleBatch(){
  selectedProofs.value=allBatchSelected.value ? [] : reviewBatch.value.map(m=>m.proof)
}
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
  savedEnabled.value=Boolean(data.enabled)
  savedMappingCount.value=data.channel_mappings?.filter(m=>m.owner && m.channel).length ?? 0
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
  noteTone.value='success'
  try {
    if(op==='load'){await load();loadError.value='';return}
    if(op==='disconnect' && !confirm(tr('Disconnect Slack and invalidate existing links?')))return
    if(op==='save'){
      const {enabled,routes,fields}=state.value!
      await axios.put(url,{enabled,routes,fields})
    } else {
      const {data}=await axios.post(url+'/settings/'+op,payload)
      if(op==='connect' || op==='reconnect'){sessionStorage.setItem('slack-state',new URL(data).searchParams.get('state')!);location.assign(data);return}
      if(op==='review-mapping'){
        const labels={missing:'Eligible but not in channel',extra:'Channel members outside the eligible audience',unlinked:'Eligible but not linked to Slack'}
        note.value=(Object.keys(labels) as (keyof typeof labels)[]).map(k=>labels[k]+' · '+(data[k].map((id:string)=>
          k==='unlinked'?state.value?.users?.[id]||id:directory.value.members[id]||id).join(', ')||'none')).join('\n')
        noteTone.value=data.extra.length && (payload as ChannelMapping).trusted_only?'warning':'neutral'
        if(data.extra.length){
          note.value+='\n'+((payload as ChannelMapping).trusted_only
            ? 'Delivery blocked: this mapping only allows trusted channel members.'
            : 'This mapping allows outside channel members.')
        }else{
          note.value+='\nNo outside channel members. Missing or unlinked Flocki members do not block delivery.'
        }
        return
      }
      if(op==='test'){note.value='Test message sent.';return}
    }
    await load()
    if(['link','unlink','unlink-profile','verify','disconnect'].includes(op))resetMatches()
    if(op==='disconnect'){directory.value={channels:{},members:{}};uid.value='';member.value='';channel.value='';resetMatches()}
    note.value=op==='link'?'Verification code sent by Slack DM.':op==='channel-mappings'?'Channel mappings saved.':'Saved.'
    code.value=''
  } catch(e:unknown){
    const detail=(e as {response?:{data?:{detail?:string}}}).response?.data?.detail
    note.value=typeof detail==='string'?detail:'Could not complete this request. Check the connection and retry.'
    noteTone.value='danger'
    if(op==='load' && !state.value)loadError.value=note.value
  } finally {busy.value=false}
}
function resetMatches(){
  matches.value=null
  selectedProofs.value=[]
  matchError.value=''
}
async function reviewEmailMatches(){
  if(busy.value || matching.value || !state.value?.manage || !state.value.workspace || !state.value.email_matching)return
  matching.value=true
  resetMatches()
  try {matches.value=(await axios.get<EmailMatch[]>(url+'/email-matches')).data}
  catch {matchError.value=tr('Could not load email matches. Check the Slack connection and try again.')}
  finally {matching.value=false}
}
async function linkEmailMatches(){
  if(busy.value || matching.value || !selectedProofs.value.length || selectedProofs.value.length>matchBatchSize)return
  busy.value=true
  note.value=''
  noteTone.value='success'
  try {
    const profiles=matches.value?.some(m=>m.person_id && selectedProofs.value.includes(m.proof))
    const {data}=await axios.post<{linked:number}>(url+'/email-matches',{proofs:selectedProofs.value})
    matches.value=(matches.value ?? []).filter(m=>!selectedProofs.value.includes(m.proof))
    selectedProofs.value=[]
    note.value=profiles ? `Linked ${data.linked} ${data.linked===1?'person':'people'} to Slack.` : `Linked ${data.linked} ${data.linked===1?'account':'accounts'}.`
    await load().catch(()=>{note.value+=' Refresh to see the updated list.'})
  }catch{
    resetMatches()
    matchError.value=tr('The matches may have changed. Refresh matches and review them again.')
    note.value='Could not link those accounts. Reload and review the matches again.'
    noteTone.value='danger'
  }finally{busy.value=false}
}
async function loadDirectory(){
  if(directoryLoading.value)return
  directoryLoading.value=true
  directoryError.value=''
  try {directory.value=(await axios.get(url+'/directory')).data}
  catch {directoryError.value='Slack directory unavailable. Check permissions and reconnect, or try refreshing.'}
  finally {directoryLoading.value=false}
}
async function open(name:Tab){
  if(busy.value || matching.value)return
  const previous=tab.value
  tab.value=name
  note.value=''
  if(['Delivery history','Connection'].includes(name))return
  if(name==='People' && previous!==name && state.value?.email_matching){
    await reviewEmailMatches()
  }
  if(tab.value===name) await loadDirectory()
}
async function initialLoad(){
  loading.value=true
  loadError.value=''
  try {await run('load')}
  finally {loading.value=false}
}
onMounted(async()=>{
  const {code,state:nonce}=route.query
  if(code && nonce && sessionStorage.getItem('slack-state')===nonce){
    sessionStorage.removeItem('slack-state')
    try {
      await router.replace({query:{}})
      await run('authorize',{code,state:nonce})
      if(!state.value){
        const authorizationError=note.value
        await load().catch(()=>{loadError.value=authorizationError || tr('Could not load Slack settings.')})
        note.value=authorizationError
        noteTone.value='danger'
      }
    } finally {loading.value=false}
  }else await initialLoad()
})
</script>

<template>
  <main class="app-page slack-page">
    <div class="app-page-section sl-shell">
      <div class="sl-breadcrumb">
        <RouterLink :to="{ name: 'integrations' }">{{ tr('Integrations') }}</RouterLink>
        <span aria-hidden="true">/</span><span>Slack</span>
      </div>
      <header class="sl-header">
        <div class="sl-brand">
          <img :src="slackMark" alt="" width="48" height="48" />
          <div class="min-w-0">
            <h1>Slack</h1>
            <p>{{ tr('Connect your church and keep people informed.') }}</p>
          </div>
        </div>
        <span v-if="state && !loading" class="sl-pill" :data-tone="connectionTone">
          <span class="sl-dot" aria-hidden="true"></span>{{ connectionLabel }}
        </span>
      </header>

      <div v-if="loading" class="app-panel sl-skeleton" role="status" :aria-label="tr('Loading Slack settings')">
        <span class="sl-skeleton-line w-1/3"></span><span class="sl-skeleton-line w-2/3"></span>
        <span class="sl-skeleton-field"></span><span class="sl-skeleton-line w-1/4"></span>
        <span class="sr-only">{{ tr('Loading Slack settings…') }}</span>
      </div>
      <div v-else-if="loadError" class="app-panel sl-card">
        <div class="sl-alert" data-tone="danger" role="alert"><strong>{{ tr('Could not load Slack settings') }}</strong><p>{{ loadError }}</p></div>
        <button type="button" class="sl-btn mt-4" @click="initialLoad">{{ tr('Try again') }}</button>
      </div>

      <template v-else-if="state">
        <div v-if="state.manage && (!state.workspace || !savedEnabled || !setupSteps[2]?.done)" class="app-panel sl-progress">
          <div class="sl-progress-label">{{ tr('Setup checklist') }}</div>
          <ol class="sl-steps" aria-label="Slack setup progress">
            <li v-for="(step,index) in setupSteps" :key="step.label" :class="{ 'sl-step-done':step.done, 'sl-step-current':!step.done && setupSteps.slice(0,index).every(item=>item.done) }">
              <span class="sl-step-number" aria-hidden="true">
                <svg v-if="step.done" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="m5 10 3 3 7-7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <template v-else>{{ index+1 }}</template>
              </span><span>{{ step.label }}<span v-if="step.done" class="sr-only"> {{ tr('complete') }}</span></span>
            </li>
          </ol>
        </div>

        <nav v-if="state.manage && state.workspace" class="sl-tabs" aria-label="Slack settings">
          <button v-for="name in tabs" :key="name" type="button" :disabled="busy || matching" :aria-pressed="tab===name" :class="{ 'sl-tab-active':tab===name }" @click="open(name)">
            <svg v-if="name==='Connection'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 6a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" stroke-linecap="round"/></svg>
            <svg v-else-if="name==='People'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <svg v-else-if="name==='Channel mappings'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 9h16M3 15h16M10 3 7 21M17 3l-3 18" stroke-linecap="round"/></svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>{{ tr(name) }}</span>
          </button>
        </nav>

        <p v-if="busy || note" role="status" class="sl-alert sl-feedback" :data-tone="busy?'neutral':noteTone">{{ busy ? tr('Working…') : note }}</p>
        <fieldset :disabled="busy || matching" class="sl-stack" :aria-busy="busy || matching">
          <section v-if="tab==='Connection'" class="sl-stack">
            <div v-if="!state.workspace && state.manage" class="app-panel sl-onboarding">
              <div class="sl-card">
                <p class="sl-eyebrow">{{ tr('Get started') }}</p>
                <h2>{{ tr('Connect a Slack workspace') }}</h2>
                <p class="sl-muted mt-2">{{ tr('Send church notifications, roster invitations and shared People Flow tasks to the workspace your team already uses.') }}</p>
                <div class="sl-actions mt-5"><button type="button" class="sl-btn sl-primary" @click="run('connect')">{{ tr('Connect Slack') }}</button></div>
                <p class="sl-help mt-3">{{ tr('You’ll be taken to Slack to review and approve the connection. Delivery stays paused until you enable it.') }}</p>
              </div>
              <aside class="sl-guide">
                <div class="sl-guide-icon"><img :src="slackMark" alt="" width="28" height="28" /></div>
                <h3>{{ tr('Before you connect') }}</h3>
                <ol class="sl-instructions">
                  <li><span>1</span><div><strong>{{ tr('Choose your church workspace') }}</strong><p>{{ tr('Sign in to the Slack workspace you want to connect.') }}</p></div></li>
                  <li><span>2</span><div><strong>{{ tr('Approve Flocki in Slack') }}</strong><p>{{ tr('Review the requested permissions, including email matching, and return to Flocki.') }}</p></div></li>
                  <li><span>3</span><div><strong>{{ tr('Choose where to send') }}</strong><p>{{ tr('Enable delivery, link people or map channels, then configure your notification rules.') }}</p></div></li>
                </ol>
              </aside>
            </div>
            <div v-else-if="!state.workspace" class="app-panel sl-card">
              <h2>{{ tr('No workspace connected') }}</h2><p class="sl-muted mt-2">{{ tr('A church administrator can connect Slack before you set up your notifications.') }}</p>
            </div>

            <template v-else>
              <div class="app-panel">
                <div class="sl-card sl-bot-header">
                  <div class="sl-bot">
                    <div class="sl-bot-icon"><img :src="slackMark" alt="" width="32" height="32" /></div>
                    <div class="min-w-0"><p class="sl-eyebrow">{{ tr('Connected workspace') }}</p><h2 class="break-words">{{ state.workspace }}</h2><p class="sl-muted">{{ tr('Slack is connected to this church.') }}</p></div>
                  </div>
                  <span class="sl-pill" data-tone="success"><span class="sl-dot"></span>{{ tr('Connected') }}</span>
                </div>
                <div v-if="state.manage" class="sl-card sl-delivery-switch">
                  <div>
                    <div class="flex flex-wrap items-center gap-2"><h3>{{ tr('Message delivery') }}</h3><span class="sl-pill" :data-tone="connectionTone">{{ connectionLabel }}</span></div>
                    <p class="sl-muted mt-1">{{ tr('Allow Flocki to send notifications to linked people and approved channels. Pausing stops normal delivery without disconnecting the workspace.') }}</p>
                    <label class="sl-check mt-3"><input type="checkbox" v-model="state.enabled"><span>{{ tr('Enable Slack delivery') }}</span></label>
                    <p v-if="Boolean(state.enabled)!==savedEnabled" class="sl-help mt-2">{{ tr('Save changes to apply the new delivery setting.') }}</p>
                  </div>
                  <button type="button" class="sl-btn sl-primary" @click="run('save')">{{ tr('Save changes') }}</button>
                </div>
              </div>

              <div v-if="state.manage" class="sl-two-col">
                <div class="app-panel sl-card sl-destination">
                  <div class="sl-icon-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
                  <div><h3>{{ tr('Direct messages') }}</h3><p class="sl-muted mt-1">{{ tr('Find matching email addresses and approve links together.') }}</p></div>
                  <span class="sl-pill" :data-tone="linkedPeopleCount?'success':'neutral'">{{ linkedPeopleCount }} {{ tr('linked') }} {{ linkedPeopleCount===1?'person':'people' }}</span>
                  <button type="button" class="sl-btn sl-text" @click="open('People')">{{ tr('Match and manage people') }} <span aria-hidden="true">→</span></button>
                </div>
                <div class="app-panel sl-card sl-destination">
                  <div class="sl-icon-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 9h16M3 15h16M10 3 7 21M17 3l-3 18" stroke-linecap="round"/></svg></div>
                  <div><h3>{{ tr('Channel destinations') }}</h3><p class="sl-muted mt-1">{{ tr('Map Flocki groups to approved Slack channels.') }}</p></div>
                  <span class="sl-pill" :data-tone="mappingCount?'success':'neutral'">{{ mappingsSupported ? mappingCount+tr(' mapped ')+(mappingCount===1?'channel':'channels') : tr('Legacy settings') }}</span>
                  <button type="button" class="sl-btn sl-text" @click="open('Channel mappings')">{{ tr('Manage channels') }} <span aria-hidden="true">→</span></button>
                </div>
              </div>

              <div class="app-panel sl-card">
                <div class="sl-section-header"><div><h2>{{ tr('My notifications') }}</h2><p class="sl-muted mt-1">{{ tr('Manage your own Slack account and direct messages.') }}</p></div>
                  <span class="sl-pill" :data-tone="state.linked?'success':'neutral'">{{ state.linked?tr('Account verified'):tr('Not linked') }}</span></div>
                <div class="sl-personal">
                  <label class="sl-check"><input type="checkbox" :checked="!state.muted" @change="run('mute',{value:!state.muted})"><span>{{ tr('Receive Slack direct messages') }}</span></label>
                  <template v-if="!state.linked">
                    <p class="sl-help">{{ tr('Ask a Flocki administrator to send you a verification code in Slack. Enter it here to link your account.') }}</p>
                    <form class="sl-inline-form" @submit.prevent="run('verify',{code})">
                      <label for="slack-verification" class="sl-label">{{ tr('Verification code') }}</label>
                      <div class="sl-inline-controls">
                        <input id="slack-verification" v-model="code" class="app-field sl-input" :placeholder="tr('Code from your Slack DM')" autocomplete="off" spellcheck="false">
                        <button type="submit" class="sl-btn sl-primary" :disabled="!code.trim()">{{ tr('Verify account') }}</button>
                      </div>
                    </form>
                  </template>
                </div>
              </div>

              <details v-if="state.manage" class="app-panel sl-advanced">
                <summary><span><strong>{{ tr('Advanced settings') }}</strong><small>{{ tr('Workspace permissions and connection management') }}</small></span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
                <div class="sl-card sl-advanced-body">
                  <div class="sl-section-header"><div><h3>{{ tr('Workspace permissions') }}</h3><p class="sl-muted mt-1">{{ tr('Reconnect if Slack access changes or email matching needs permission.') }}</p></div><button type="button" class="sl-btn" @click="run('reconnect')">{{ tr('Reconnect Slack') }}</button></div>
                  <div class="sl-disconnect mt-4"><div><h3>{{ tr('Disconnect workspace') }}</h3><p class="sl-muted mt-1">{{ tr('Disconnecting invalidates existing Slack links.') }}</p></div><button type="button" class="sl-btn sl-danger" @click="run('disconnect')">{{ tr('Disconnect') }}</button></div>
                </div>
              </details>
              <p v-else class="sl-help">{{ tr('An administrator with integration access manages church delivery, connections and destinations.') }}</p>
            </template>
          </section>

          <section v-if="state.manage && state.workspace && tab==='People'" class="sl-stack">
            <div v-if="state.email_matching !== undefined" class="app-panel sl-card sl-match-card">
              <div class="sl-section-header"><div><p class="sl-eyebrow">{{ tr('Recommended') }}</p><h2>{{ tr('Match by email') }}</h2><p class="sl-muted mt-1">{{ tr('Flocki matches email addresses from your People directory with your connected Slack workspace. Review the people before approving their links.') }}</p></div>
                <button v-if="!state.email_matching" type="button" class="sl-btn sl-primary" @click="run('reconnect')">{{ tr('Reconnect to allow email matching') }}</button>
                <button v-else type="button" class="sl-btn" :disabled="matching" @click="reviewEmailMatches">{{ matching?tr('Finding matches…'):tr('Refresh matches') }}</button></div>
              <p class="sl-help mt-3">{{ tr('No links are created until you approve. Shared or ambiguous addresses are skipped. People without a Flocki account can receive roster invitations. Linking does not create a login or grant permissions.') }}</p>
              <div v-if="matching" class="sl-empty" aria-live="polite">{{ tr('Finding email matches in Slack…') }}</div>
              <p v-else-if="matchError" role="alert" class="sl-alert mt-4" data-tone="danger">{{ matchError }}</p>
              <template v-else-if="matches">
                <div v-if="!matches.length" class="sl-empty"><strong>{{ tr('No unlinked, one-to-one matches found.') }}</strong><p>{{ tr('Try again after updating email addresses, or link with a code.') }}</p></div>
                <template v-else>
                  <div class="sl-match-toolbar">
                    <div><strong>{{ matches.length }} {{ matches.length===1?'match':'matches' }} {{ tr('found') }}</strong><p class="sl-help">{{ matches.length>matchBatchSize?tr('Review up to 50 at a time.'):tr('Check that the names belong to the same person.') }}</p></div>
                    <button type="button" class="sl-btn sl-small" @click="toggleBatch">{{ allBatchSelected?tr('Clear selection'):matches.length>matchBatchSize?tr('Select first 50'):tr('Select all matches') }}</button>
                  </div>
                  <ul class="sl-list sl-match-list" :aria-label="tr('Suggested account links')">
                    <li v-for="match in reviewBatch" :key="match.proof" class="sl-match-row"><label class="sl-check">
                      <input type="checkbox" :value="match.proof" v-model="selectedProofs">
                      <span class="sl-match-pair"><span><strong>{{ match.person }}</strong><small class="sl-help">{{ match.person_id?'Flocki person':'Flocki account' }}</small></span><span class="sl-match-arrow" aria-hidden="true">↔</span><span><strong>{{ match.slack_name }}</strong><small class="sl-help">{{ tr('Slack account') }}</small></span></span>
                    </label></li>
                  </ul>
                  <div class="sl-match-toolbar sl-match-footer"><p class="sl-help">{{ selectedProofs.length }} {{ tr('selected for approval') }}</p><button type="button" class="sl-btn sl-primary" :disabled="!selectedProofs.length || selectedProofs.length>matchBatchSize" @click="linkEmailMatches">{{ tr('Link selected (') }}{{ selectedProofs.length }})</button></div>
                </template>
              </template>
            </div>
            <div class="app-panel sl-card">
              <div class="sl-section-header"><div><h2>{{ tr('Linked people') }}</h2><p class="sl-muted mt-1">{{ tr('Choose who can receive direct messages and roster invitations.') }}</p></div><button type="button" class="sl-btn" :disabled="directoryLoading" @click="loadDirectory">{{ tr('Refresh directory') }}</button></div>
              <p v-if="directoryError" class="sl-alert mt-4" data-tone="danger" role="alert">{{ directoryError }}</p>
              <p v-else-if="directoryLoading" class="sl-help mt-3">{{ tr('Loading Slack directory…') }}</p>
              <div v-if="!linkedCount && !state.profile_links?.length" class="sl-empty"><strong>{{ tr('No linked people yet.') }}</strong><p>{{ state.email_matching ? tr('Review the email matches above or send a verification code below.') : tr('Send a verification code below, or grant email matching permission if available.') }}</p></div>
              <ul v-else class="sl-list" :aria-label="tr('Linked Slack people')">
                <li v-for="(slackId,id) in legacyAccounts" :key="id" class="sl-list-row">
                  <div class="sl-list-icon"><img :src="slackMark" alt="" width="22" height="22"></div>
                  <div class="sl-list-main"><p class="font-semibold">{{ state.users?.[id] || 'Flocki account' }} <span aria-hidden="true">·</span> {{ directory.members[slackId] || slackId }}</p><p class="sl-help">{{ tr('Verified Slack account') }}</p></div>
                  <span class="sl-pill" data-tone="success">{{ tr('Verified') }}</span>
                </li>
                <li v-for="link in state.profile_links" :key="'profile-'+link.person_id" class="sl-list-row">
                  <div class="sl-list-icon"><img :src="slackMark" alt="" width="22" height="22"></div>
                  <div class="sl-list-main"><p class="font-semibold">{{ link.person }} · {{ directory.members[link.member] || link.member }}</p><p class="sl-help">{{ link.valid===false?tr('Email or profile changed · unlink and review again'):link.account_uid!=null?tr('Linked People profile · Account notifications and roster invitations'):tr('Linked People profile · Roster invitations only') }}</p></div>
                  <div class="sl-list-actions"><span class="sl-pill" :data-tone="link.valid===false?'warning':'success'">{{ link.valid===false?tr('Review needed'):tr('Linked') }}</span><button type="button" class="sl-btn sl-small sl-danger" @click="run('unlink-profile',{person_id:link.person_id})">{{ tr('Unlink profile') }}</button></div>
                </li>
              </ul>
            </div>
            <div class="app-panel sl-onboarding">
              <div class="sl-card"><p class="sl-eyebrow">{{ tr('Manual linking') }}</p><h2>{{ tr('Link with a code') }}</h2><p class="sl-muted mt-2">{{ tr('For unmatched accounts, a person with a Flocki login can confirm a code from Slack in their own settings within ten minutes.') }}</p>
                <div class="sl-form">
                  <label for="slack-user" class="sl-label">{{ tr('Flocki account (manual verification)') }}</label>
                  <select id="slack-user" aria-label="Flocki user" v-model="uid" class="app-field sl-input"><option value="">{{ tr('Choose Flocki user') }}</option>
                    <option v-for="(name,id) in state.users" :key="id" :value="id">{{ name }} {{ state.accounts?.[id]?tr(' · Verified'):'' }}</option></select>
                  <label for="slack-member" class="sl-label mt-2">{{ tr('Slack member') }}</label>
                  <select id="slack-member" aria-label="Slack member" v-model="member" class="app-field sl-input" :disabled="directoryLoading"><option value="">{{ tr('Choose Slack member') }}</option>
                    <option v-for="(name,id) in directory.members" :key="id" :value="id">{{ name }} · {{ id }}</option></select>
                  <div class="sl-actions"><button type="button" class="sl-btn sl-primary" :disabled="!uid || !member || directoryLoading || !!directoryError" @click="run('link',{uid,member})">{{ tr('Send verification') }}</button>
                    <button type="button" class="sl-btn sl-danger" :disabled="!uid" @click="run('unlink',{uid})">{{ tr('Unlink') }}</button></div>
                </div>
              </div>
              <aside class="sl-guide"><h3>{{ tr('How verification works') }}</h3><ol class="sl-instructions">
                <li><span>1</span><div><strong>{{ tr('Select both accounts') }}</strong><p>{{ tr('Choose the Flocki user and the matching Slack member.') }}</p></div></li>
                <li><span>2</span><div><strong>{{ tr('Send a verification code') }}</strong><p>{{ tr('Flocki sends a private message to the selected Slack account.') }}</p></div></li>
                <li><span>3</span><div><strong>{{ tr('The user confirms') }}</strong><p>{{ tr('They enter the code under My notifications. The link is verified without granting extra Flocki permissions.') }}</p></div></li>
              </ol></aside>
            </div>
          </section>

          <section v-if="state.manage && state.workspace && tab==='Channel mappings'" class="sl-stack">
            <div class="app-panel sl-card">
              <div class="sl-section-header"><div><h2>{{ tr('Channel mappings') }}</h2><p class="sl-muted mt-1">{{ tr('Map Flocki groups to Slack channels. Mappings only choose where notifications can go.') }}</p></div>
                <button type="button" class="sl-btn" :disabled="directoryLoading" @click="loadDirectory">{{ tr('Refresh directory') }}</button></div>
              <p class="sl-alert mt-4" data-tone="neutral">{{ tr('Use') }} <RouterLink :to="{name:'notification-rules'}" class="sl-link">{{ tr('Notification rules') }}</RouterLink> {{ tr('to decide when messages are sent. Existing Slack deliveries are kept for compatibility. Invite the Flocki app to channels before using them.') }}</p>
              <p v-if="directoryError" class="sl-alert mt-3" data-tone="danger" role="alert">{{ directoryError }}</p>
              <p v-else-if="directoryLoading" class="sl-help mt-3">{{ tr('Loading Slack directory…') }}</p>
              <p v-if="!mappingsSupported" class="sl-alert mt-3">{{ tr('Channel mappings are not available from this API yet. Your existing Slack delivery settings are unchanged.') }}</p>
              <template v-else>
                <div v-if="!state.channel_mappings?.length" class="sl-empty"><strong>{{ tr('No channel mappings yet.') }}</strong><p>{{ tr('Add a mapping to approve your first Slack destination.') }}</p></div>
                <div v-else class="sl-mappings">
                  <article v-for="(mapping,i) in state.channel_mappings" :key="i" class="sl-mapping" :aria-label="tr('Channel mapping')">
                    <div class="sl-section-header"><div class="sl-mapping-title"><div class="sl-icon-box sl-hash-icon" aria-hidden="true">#</div><div><strong>{{ state.owners?.[mapping.owner] || tr('New mapping') }}</strong><p class="sl-help">{{ directory.channels[mapping.channel] ? '#'+directory.channels[mapping.channel] : tr('Choose a Slack destination') }}</p></div></div>
                      <span class="sl-pill" :data-tone="mapping.trusted_only?'success':'warning'">{{ mapping.trusted_only?tr('Trusted members only'):tr('Outside members allowed') }}</span></div>
                    <div class="sl-map-fields">
                      <label class="sl-label">{{ tr('Flocki group') }}<select v-model="mapping.owner" :aria-label="tr('Group')" class="app-field sl-input"><option value="">{{ tr('Choose group') }}</option>
                        <option v-if="mapping.owner && !state.owners?.[mapping.owner]" :value="mapping.owner">{{ tr('Unavailable group') }}</option>
                        <option v-for="(name,id) in state.owners" :key="id" :value="id">{{ name }}</option></select></label>
                      <label class="sl-label">{{ tr('Slack channel') }}<select v-model="mapping.channel" aria-label="Slack channel" class="app-field sl-input" :disabled="directoryLoading"><option value="">{{ tr('Choose channel') }}</option>
                        <option v-if="mapping.channel && !directory.channels[mapping.channel]" :value="mapping.channel">{{ tr('Unavailable channel') }}</option>
                        <option v-for="(name,id) in directory.channels" :key="id" :value="id">#{{ name }}</option></select></label>
                    </div>
                    <label class="sl-check"><input type="checkbox" v-model="mapping.trusted_only"><span>{{ tr('Only send to trusted channel members') }}</span></label>
                    <p class="sl-help">{{ mapping.trusted_only?tr('Outside Slack members block protected delivery. Missing or unlinked Flocki members do not block it.'):tr('This mapping allows outside channel members.') }}</p>
                    <div class="sl-actions"><button type="button" class="sl-btn sl-small" :disabled="!mapping.channel || !mapping.owner || directoryLoading" @click="run('review-mapping',mapping)">{{ tr('Review membership') }}</button><button type="button" class="sl-btn sl-small sl-danger" @click="state.channel_mappings?.splice(i,1)">{{ tr('Remove mapping') }}</button></div>
                  </article>
                </div>
                <p v-if="state.channel_mappings?.length && !mappingsValid" class="sl-alert mt-3" data-tone="warning">{{ tr('Choose a group and channel for each mapping. The same pair can only be added once.') }}</p>
                <div class="sl-actions mt-4"><button type="button" class="sl-btn" @click="addMapping">{{ tr('Add mapping') }}</button><button type="button" class="sl-btn sl-primary" :disabled="!mappingsValid" @click="saveMappings">{{ tr('Save mappings') }}</button></div>
              </template>
            </div>
            <div class="app-panel sl-card">
              <div class="sl-section-header"><div><h2>{{ tr('Test delivery') }}</h2><p class="sl-muted mt-1">{{ tr('Send a test message to a channel the Flocki app has joined.') }}</p></div></div>
              <div class="sl-inline-form"><label for="slack-test" class="sl-label">{{ tr('Slack destination') }}</label><div class="sl-inline-controls">
                <select id="slack-test" :aria-label="tr('Test destination')" v-model="channel" class="app-field sl-input" :disabled="directoryLoading"><option value="">{{ tr('Choose a channel') }}</option>
                  <option v-for="(name,id) in directory.channels" :key="id" :value="id">#{{ name }}</option></select>
                <button type="button" class="sl-btn sl-primary" :disabled="!channel || directoryLoading || !!directoryError" @click="run('test',{channel})">{{ tr('Send test') }}</button>
              </div></div>
            </div>
          </section>

          <section v-if="state.manage && state.workspace && tab==='Delivery history'" class="app-panel sl-card">
            <div class="sl-section-header"><div><h2>{{ tr('Delivery history') }}</h2><p class="sl-muted mt-1">{{ tr('Review recent Slack messages and retry eligible deliveries.') }}</p></div>
              <button type="button" class="sl-btn" @click="run('load')">{{ tr('Refresh') }}</button></div>
            <div class="sl-filter"><label for="slack-delivery-filter" class="sl-label">{{ tr('Status') }}</label><select id="slack-delivery-filter" v-model="deliveryFilter" class="app-field sl-input">
              <option value="">{{ tr('All') }}</option><option v-for="status in ['pending','sent','blocked','failed','skipped','obsolete','deduplicated','closed']" :key="status" :value="status">{{ statusLabel(status) }}</option></select></div>
            <div v-if="!jobs.length" class="sl-empty"><strong>{{ deliveryFilter?tr('No deliveries match this filter.'):tr('No Slack deliveries yet.') }}</strong><p>{{ tr('Messages will appear here as Flocki sends them.') }}</p></div>
            <ul v-else class="sl-list" aria-label="Slack deliveries">
              <li v-for="job in jobs" :key="job.id" class="sl-list-row">
                <div class="sl-list-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 5h18v12h-9l-5 4v-4H3z" stroke-linejoin="round"/><path d="M7 9h10m-10 4h6" stroke-linecap="round"/></svg></div>
                <div class="sl-list-main"><p class="font-semibold">{{ deliveryLabels[job.kind] || statusLabel(job.kind) }}</p><p class="sl-help">{{ formatWhen(job.created) }}</p></div>
                <div class="sl-list-actions"><span class="sl-pill" :data-tone="statusTone(job.status)">{{ statusLabel(job.status) }}</span><button v-if="['blocked','pending','failed'].includes(job.status)" type="button" class="sl-btn sl-small" @click="run('retry',{id:job.id})">{{ tr('Retry') }}</button></div>
              </li>
            </ul>
          </section>
        </fieldset>
      </template>
    </div>
  </main>
</template>

<style scoped>
.sl-shell { max-width: 1160px; margin-inline: auto; display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.sl-breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #64748b; }
.sl-breadcrumb a { text-decoration: none; font-weight: 600; }
.sl-breadcrumb a:hover { text-decoration: underline; }
.sl-header, .sl-section-header, .sl-bot-header, .sl-delivery-switch, .sl-disconnect { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.sl-brand, .sl-bot, .sl-card-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.sl-brand > img { flex: none; }
.sl-brand p { color: #64748b; font-size: 14px; margin-top: 3px; }
.sl-card { padding: 22px; min-width: 0; }
.sl-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.sl-card h3, .sl-guide h3 { font-size: 15px; font-weight: 650; color: #1e293b; }
.sl-card-heading { gap: 11px; }
.sl-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.sl-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.sl-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.sl-progress { padding: 14px 20px; display: flex; align-items: center; flex-wrap: wrap; gap: 14px 22px; }
.sl-progress-label { color: #64748b; font-size: 12px; font-weight: 650; flex: none; }
.sl-steps { display: flex; align-items: center; flex: 1; gap: 14px; list-style: none; min-width: 0; margin: 0; padding: 0; }
.sl-steps li { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #64748b; flex: 1; min-width: 0; }
.sl-steps li:not(:last-child)::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; margin-left: 4px; }
.sl-step-number { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 12px; }
.sl-step-done .sl-step-number { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.sl-step-done { color: #334155 !important; }
.sl-step-current .sl-step-number { background: #e0f2fe; border-color: #7dd3fc; color: #075985; }
.sl-step-current { color: #075985 !important; }
.sl-tabs { display: flex; align-items: stretch; gap: 4px; border-bottom: 1px solid #dbe2ea; }
.sl-tabs button { display: flex; align-items: center; gap: 8px; padding: 12px 18px; border-bottom: 2px solid transparent; color: #64748b; font-size: 14px; font-weight: 600; margin-bottom: -1px; transition: background .15s,color .15s; cursor: pointer; }
.sl-tabs button:hover { color: #0369a1; background: #f0f9ff; }
.sl-tabs button.sl-tab-active { color: #0369a1; border-bottom-color: #0284c7; }
.sl-tabs svg { width: 18px; height: 18px; flex: none; }
.sl-stack { display: grid; gap: 16px; min-width: 0; }
.sl-onboarding { display: grid; grid-template-columns: minmax(0,1.35fr) minmax(0,1fr); }
.sl-guide { background: #f8fafc; border-left: 1px solid #e2e8f0; padding: 22px; min-width: 0; }
.sl-guide-icon { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: white; border: 1px solid #e2e8f0; margin-bottom: 12px; }
.sl-instructions { display: grid; gap: 16px; margin: 15px 0 0; padding: 0; list-style: none; }
.sl-instructions li { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; line-height: 1.45; color: #64748b; min-width: 0; }
.sl-instructions li > span { flex: none; display: grid; place-items: center; background: #e0f2fe; color: #0369a1; border-radius: 8px; width: 25px; height: 25px; font-size: 12px; font-weight: 700; }
.sl-instructions strong { display: block; font-weight: 650; color: #334155; margin: 2px 0 3px; }
.sl-instructions code { font-size: 12px; background: #e2e8f0; border-radius: 4px; padding: 1px 4px; }
.sl-form { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; min-width: 0; }
.sl-label { font-size: 13px; color: #334155; font-weight: 650; }
.sl-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.sl-actions, .sl-inline-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.sl-inline-controls { margin-top: 0; flex-wrap: nowrap; }
.sl-inline-controls .sl-input { flex: 1; width: auto; }
.sl-inline-form { display: grid; gap: 8px; max-width: 520px; margin-top: 16px; }
.sl-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; text-decoration: none; cursor: pointer; transition: background .15s,border-color .15s; }
.sl-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; color: #1e293b; }
.sl-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.sl-primary { background: #0369a1; border-color: #0369a1; color: white; }
.sl-primary:hover:not(:disabled) { background: #075985; border-color: #075985; color: white; }
.sl-primary:disabled { color: white; background: #94a3b8; border-color: #94a3b8; }
.sl-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.sl-danger { color: #b91c1c; border-color: #fecaca; }
.sl-danger:hover:not(:disabled) { color: #991b1b; background: #fef2f2; border-color: #fca5a5; }
.sl-text { border-color: transparent; color: #0369a1; background: transparent; padding-inline: 0; align-self: flex-start; }
.sl-text:hover:not(:disabled) { color: #075985; background: transparent; border-color: transparent; text-decoration: underline; }
.sl-btn:focus-visible, .sl-tabs button:focus-visible, summary:focus-visible { outline: 2px solid #0284c7; outline-offset: 3px; }
.sl-pill { display: inline-flex; align-items: center; flex: none; gap: 6px; border-radius: 999px; padding: 5px 10px; font-size: 11.5px; line-height: 1.2; font-weight: 650; background: #f1f5f9; color: #475569; }
.sl-pill[data-tone="success"] { background: #dcfce7; color: #166534; }
.sl-pill[data-tone="warning"] { background: #fef3c7; color: #92400e; }
.sl-pill[data-tone="danger"] { background: #fee2e2; color: #991b1b; }
.sl-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.sl-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.sl-alert[data-tone="success"] { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
.sl-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.sl-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.sl-bot-icon, .sl-list-icon, .sl-icon-box { flex: none; border-radius: 11px; display: grid; place-items: center; width: 44px; height: 44px; background: #f0f9ff; color: #0369a1; }
.sl-icon-box svg, .sl-list-icon svg { width: 21px; height: 21px; }
.sl-list-icon { width: 36px; height: 36px; background: #f8fafc; border: 1px solid #e2e8f0; }
.sl-delivery-switch { border-top: 1px solid #e2e8f0; background: #fbfdff; }
.sl-delivery-switch > div { flex: 1; min-width: 0; }
.sl-two-col { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px; }
.sl-destination { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.sl-destination .sl-text { margin-top: auto; }
.sl-advanced summary { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 18px 22px; cursor: pointer; list-style: none; color: #334155; font-size: 14px; }
.sl-advanced summary::-webkit-details-marker { display: none; }
.sl-advanced summary small { display: block; color: #64748b; margin-top: 3px; font-size: 12px; }
.sl-advanced[open] summary svg { transform: rotate(180deg); }
.sl-disconnect { border-top: 1px solid #fee2e2; padding-top: 16px; }
.sl-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.sl-empty strong { color: #334155; font-size: 14px; }
.sl-empty .sl-icon-box { margin-bottom: 5px; }
.sl-list { display: grid; list-style: none; padding: 0; margin-top: 14px; }
.sl-list-row { display: flex; align-items: flex-start; gap: 12px; padding: 16px 0; border-top: 1px solid #e2e8f0; font-size: 13px; }
.sl-list-main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.sl-list-main .sl-help { margin-top: 4px; }
.sl-list-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.sl-filter { display: flex; align-items: center; gap: 10px; margin-top: 18px; max-width: 240px; }
.sl-filter select { flex: 1; }
.sl-skeleton { padding: 24px; display: grid; gap: 12px; }
.sl-skeleton-line, .sl-skeleton-field { display: block; background: #e2e8f0; height: 16px; border-radius: 6px; animation: sl-pulse 1.5s infinite alternate; }
.sl-skeleton-field { height: 44px; margin-top: 12px; }
@keyframes sl-pulse { to { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .sl-skeleton-line,.sl-skeleton-field { animation: none; } }
@media (max-width: 700px) {
  .sl-shell { gap: 14px; }
  .sl-brand > img { width: 40px; height: 40px; }
  .sl-brand { gap: 10px; }
  .sl-brand p { font-size: 13px; }
  .sl-header { gap: 10px; }
  .sl-card, .sl-guide { padding: 17px; }
  .sl-onboarding, .sl-two-col { grid-template-columns: minmax(0,1fr); }
  .sl-guide { border-top: 1px solid #e2e8f0; border-left: 0; }
  .sl-progress { padding: 13px; gap: 10px; align-items: stretch; flex-direction: column; }
  .sl-steps { gap: 9px; }
  .sl-steps li { flex-direction: column; align-items: flex-start; gap: 6px; font-size: 11px; }
  .sl-steps li::after { display: none; }
  .sl-tabs { gap: 0; }
  .sl-tabs button { flex: 1; flex-direction: column; justify-content: center; gap: 5px; padding: 10px 3px; font-size: 11.5px; text-align: center; }
  .sl-tabs svg { width: 17px; height: 17px; }
  .sl-delivery-switch { align-items: stretch; flex-direction: column; }
  .sl-actions .sl-btn { flex: 1; }
  .sl-inline-controls { flex-wrap: wrap; }
  .sl-inline-controls .sl-input { flex: 1 1 100%; }
  .sl-inline-controls .sl-btn { width: 100%; }
  .sl-input { font-size: 16px; }
  .sl-advanced summary { padding: 16px 17px; }
  .sl-list-row { display: grid; grid-template-columns: 34px minmax(0,1fr); gap: 9px; }
  .sl-list-actions { grid-column: 2; justify-content: flex-start; }
  .sl-section-header { align-items: flex-start; }
}

.sl-feedback { white-space: pre-line; }
.sl-stack { padding: 0; border: 0; }
.sl-personal { display: grid; gap: 10px; margin-top: 18px; }
.sl-check { display: flex; align-items: flex-start; gap: 10px; font-size: 14px; color: #334155; line-height: 1.5; cursor: pointer; }
.sl-check input { width: 18px; height: 18px; margin-top: 2px; flex: none; accent-color: #0369a1; }
.sl-check input:focus-visible { outline: 2px solid #0284c7; outline-offset: 3px; }
.sl-advanced-body { border-top: 1px solid #e2e8f0; }
.sl-link { color: #0369a1; text-decoration: underline; font-weight: 600; }
.sl-match-card { border-top: 3px solid #0284c7; }
.sl-match-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 12px; margin-top: 14px; background: #f0f9ff; border-radius: 9px; color: #334155; font-size: 13px; }
.sl-match-list { max-height: 420px; overflow-y: auto; margin-top: 8px; padding-inline: 4px; }
.sl-match-pair { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr); gap: 12px; align-items: center; }
.sl-match-pair small { display: block; }
.sl-match-arrow { color: #94a3b8; }
.sl-match-footer { background: #f8fafc; }
@media (max-width: 500px) {
  .sl-match-pair { grid-template-columns: minmax(0,1fr); gap: 5px; }
  .sl-match-arrow { display: none; }
  .sl-match-footer .sl-primary { width: 100%; }
}
.sl-match-row { padding: 12px 0; border-top: 1px solid #e2e8f0; overflow-wrap: anywhere; }
.sl-mappings { display: grid; gap: 12px; margin-top: 18px; }
.sl-mapping { display: grid; gap: 12px; padding: 16px; border: 1px solid #e2e8f0; border-radius: 12px; min-width: 0; }
.sl-mapping-title { display: flex; align-items: center; gap: 12px; min-width: 0; font-size: 14px; overflow-wrap: anywhere; color: #334155; }
.sl-hash-icon { width: 36px; height: 36px; font-size: 23px; font-weight: 650; }
.sl-map-fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; }
.sl-map-fields label { display: grid; gap: 6px; min-width: 0; }
.sl-map-fields select { width: 100%; }
.sl-tabs button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 700px) {
  .sl-tabs button { min-width: 0; font-size: 11px; }
  .sl-tabs button span { overflow-wrap: anywhere; }
  .sl-map-fields { grid-template-columns: minmax(0,1fr); }
  .sl-mapping { padding: 13px; }
  .sl-mapping-title { align-items: flex-start; }
  .sl-list-row > .sl-pill { grid-column: 2; justify-self: start; }
}
</style>
