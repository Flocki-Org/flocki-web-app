<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { axios as defaultAxios } from '@/axios'
import slackMark from '@/assets/slack-mark.svg'

type Status = {
  person_id: number
  can_manage: boolean
  connected: boolean
  workspace?: string | null
  email_matching: boolean
  has_email: boolean
  state: 'not_connected' | 'unlinked' | 'linked' | 'review_needed' | 'pending'
  member?: string | null
}
type Match = { person_id: number; slack_name: string; proof: string }
const props = defineProps<{ personId: number }>()
const api = inject<AxiosInstance>('axios', defaultAxios)
const path = computed(() => '/integrations/slack/people/' + props.personId)
const status = ref<Status | null>(null)
const match = ref<Match | null>(null)
const loading = ref(false)
const matching = ref(false)
const busy = ref(false)
const attempted = ref(false)
const error = ref('')
const notice = ref('')
let generation = 0
const labels: Record<Status['state'], string> = {
  not_connected:'Not connected', unlinked:'Not linked', linked:'Linked', review_needed:'Review needed', pending:'Verification pending',
}
const canMatch = computed(() => Boolean(status.value?.can_manage && status.value.state === 'unlinked' && status.value.email_matching && status.value.has_email))
function message(err: unknown) {
  const response = (err as {response?: {data?: {detail?: unknown};status?:number}})?.response
  return typeof response?.data?.detail === 'string' ? response.data.detail : tr('Could not load Slack linking. Try again.')
}
async function load() {
  const request = ++generation
  loading.value = true; matching.value = false; busy.value = false; status.value = null
  match.value = null; attempted.value = false; error.value = ''
  try {
    const {data} = await api.get<Status>(path.value)
    if (generation === request && data.person_id === props.personId) status.value = data
  } catch (err) { if (generation === request) error.value = message(err) }
  finally { if (generation === request) loading.value = false }
}
watch(path, () => { notice.value = ''; void load() }, {immediate:true})
onUnmounted(() => { generation++ })
async function findMatch() {
  if (!canMatch.value || matching.value || busy.value) return
  const request = generation
  matching.value = true; error.value = ''; notice.value = ''; match.value = null; attempted.value = false
  try {
    const {data} = await api.get<{match: Match | null}>(path.value + '/email-match')
    if (generation === request) {
      match.value = data.match?.person_id === props.personId ? data.match : null
      attempted.value = true
    }
  } catch (err) { if (generation === request) error.value = message(err) }
  finally { if (generation === request) matching.value = false }
}
async function link() {
  if (!canMatch.value || !match.value || busy.value || matching.value) return
  const request = generation
  busy.value = true; error.value = ''; notice.value = ''
  try {
    await api.post(path.value + '/email-match', {proof:match.value.proof})
    if (generation === request) {
      notice.value = 'Slack account linked.'
      await load()
    }
  } catch (err) {
    if (generation === request) {
      error.value = message(err)
      match.value = null
      attempted.value = false
    }
  } finally { if (generation === request) busy.value = false }
}
</script>
<template>
  <section class="app-panel" aria-labelledby="slack-link-title">
    <div class="flex flex-wrap items-center justify-between gap-3 app-panel-pad pt-5 pb-4">
      <div class="flex items-center gap-3 min-w-0">
        <img :src="slackMark" alt="" width="34" height="34" class="shrink-0">
        <div><h2 id="slack-link-title" class="text-base font-semibold text-slate-800">Slack</h2><p class="text-xs text-slate-500">{{ tr('Private notifications \x26 roster replies') }}</p></div>
      </div>
      <button type="button" class="app-action-secondary" :disabled="loading || matching || busy" @click="load">{{ tr('Refresh status') }}</button>
    </div>
    <div class="app-panel-pad pb-5 space-y-3 text-sm text-slate-700">
      <p v-if="loading" role="status" class="text-slate-500">{{ tr('Loading Slack status…') }}</p>
      <template v-else-if="status">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
            :class="status.state==='linked' ? 'bg-emerald-100 text-emerald-800' : ['review_needed','pending'].includes(status.state) ? 'bg-amber-100 text-amber-900' : 'bg-slate-200 text-slate-700'">
            <span class="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true"></span>{{ labels[status.state] }}
          </span>
          <p v-if="status.workspace" class="font-semibold mt-2 break-words">{{ status.workspace }}</p>
          <p v-if="status.member" class="text-xs text-slate-500 mt-1 break-all">{{ tr('Slack member ID:') }} {{ status.member }}</p>
        </div>
        <p v-if="status.state==='not_connected'">{{ tr('Slack has not been connected to this church.') }}</p>
        <p v-else-if="status.state==='review_needed'">{{ tr('The linked email or profile changed. Review and unlink the old match before linking again.') }}</p>
        <p v-else-if="status.state==='pending'">{{ tr('An existing Slack verification is waiting to be completed.') }}</p>
        <p v-else-if="status.state==='unlinked' && !status.can_manage">{{ tr('Ask a church administrator to review your Slack email match.') }}</p>
        <p v-else-if="status.state==='unlinked' && !status.email_matching">{{ tr('Reconnect Slack in integration settings to allow email matching.') }}</p>
        <p v-else-if="status.state==='unlinked' && !status.has_email">{{ tr('Add an email address to the person\'s profile before matching.') }}</p>
        <template v-if="canMatch">
          <p>{{ tr('Match using the person\'s email address in Flocki and the connected Slack workspace. Review before linking; no Flocki account is required.') }}</p>
          <button class="app-action-secondary" type="button" :disabled="matching || busy" @click="findMatch">{{ matching ? tr('Finding match…') : attempted ? tr('Find match again') : tr('Find email match') }}</button>
          <div v-if="match" class="rounded-xl border border-sky-200 bg-sky-50 p-4 space-y-3">
            <p class="text-xs font-semibold uppercase tracking-wide text-sky-800">{{ tr('Suggested match') }}</p>
            <p class="font-semibold text-slate-900 break-words">{{ match.slack_name }}</p>
            <p class="text-xs text-slate-600">{{ tr('One unique email match. Confirm that this is the correct Slack member.') }}</p>
            <button type="button" class="app-action-primary" :disabled="busy || matching" @click="link">{{ busy ? tr('Linking…') : tr('Link Slack account') }}</button>
          </div>
          <p v-else-if="attempted" class="text-slate-600">{{ tr('No unique, unlinked email match was found. Check both email addresses or use manual verification in Slack settings.') }}</p>
        </template>
        <router-link v-if="status.can_manage" :to="{name:'slack-settings'}" class="app-action-secondary">{{ tr('Slack settings') }}</router-link>
      </template>
      <p v-if="notice" role="status" class="text-emerald-800">{{ notice }}</p>
      <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    </div>
  </section>
</template>
