<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, onMounted } from 'vue'
import { axios } from '@/axios'

const token = window.location.hash.slice(1)
const state = ref<'ready'|'saving'|'done'|'invalid'|'error'>(token ? 'ready' : 'invalid')

const options = ref<{key:string;label:string}[]>([])
const choices = ref<string[]>([])
const all = ref(false)
const loading = ref(true)
async function loadOptions(){
  if (!token) return
  loading.value=true
  try{
    options.value=(await axios.post('/notification-rules/email-options',{token})).data
    state.value='ready'
  }catch(e){
    state.value=(e as {response?:{status:number}}).response?.status===400?'invalid':'error'
  }finally{loading.value=false}
}
onMounted(loadOptions)

async function unsubscribe() {
  if (!['ready','error'].includes(state.value)) return
  state.value = 'saving'
  try {
    await axios.post('/notification-rules/email-unsubscribe', { token, choices: all.value ? ['all'] : choices.value })
    state.value = 'done'
    window.history.replaceState(window.history.state, '', window.location.pathname)
  } catch (error) {
    const status = (error as {response?:{status?:number}}).response?.status
    state.value = status === 400 || status === 422 ? 'invalid' : 'error'
  }
}
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-slate-50 p-5 text-slate-900">
    <section class="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
      <p class="font-bold text-sky-800">Flocki</p>
      <template v-if="state === 'done'">
        <h1 role="status" class="text-2xl font-semibold">{{ tr('You’re unsubscribed') }}</h1>
        <p>{{ all ? tr('All notification emails from this church are off.') : tr('Stopped emails for ') + options.filter(o=>choices.includes(o.key)).map(o=>o.label).join(', ') + '.' }} {{ tr('To turn them back on, open the notification bell in Flocki and select Subscriptions.') }}</p>
      </template>
      <template v-else-if="state === 'invalid'">
        <h1 class="text-2xl font-semibold">{{ tr('This link is invalid') }}</h1>
        <p>{{ tr('Use the link in a recent email or open the notification bell in Flocki and turn off Email notifications under Subscriptions.') }}</p>
      </template>
      <p v-else-if="loading">{{ tr('Loading email options…') }}</p>
      <button v-else-if="!options.length" @click="loadOptions">{{ tr('Couldn’t load options. Try again') }}</button>
      <template v-else>
        <h1 class="text-2xl font-semibold">{{ tr('Which emails should stop?') }}</h1>
        <p>{{ tr('Choose one or more categories. Other email preferences will stay as they are.') }}</p>
        <fieldset :disabled="state==='saving'" class="space-y-3">
          <label v-for="o in options" :key="o.key" class="flex items-center gap-3">
            <input v-model="choices" type="checkbox" :value="o.key" :disabled="all">{{o.label}}
          </label>
          <p v-if="options.some(o=>o.key.startsWith('mute:group:'))" class="text-sm text-slate-600">{{ tr('A team selection stops emails sent through that team. You may still receive the same activity directly or through another group.') }}</p>
          <label class="flex items-center gap-3 border-t pt-4 font-semibold"><input v-model="all" type="checkbox">{{ tr('All notification emails from this church') }}</label>
        </fieldset>
        <p class="text-sm text-slate-600">{{ tr('Your Flocki inbox, Slack notifications, Telegram notifications and account security emails won’t change.') }}</p>
        <p v-if="state === 'error'" role="alert">{{ tr('We couldn’t confirm your request. Please try again.') }}</p>
        <button type="button" class="w-full rounded-lg bg-sky-800 py-3 font-semibold text-white disabled:opacity-60" :disabled="state === 'saving' || (!all && !choices.length)" @click="unsubscribe">
          {{ state === 'saving' ? tr('Unsubscribing…') : all ? tr('Unsubscribe from all') : tr('Unsubscribe from selected') }}
        </button>
        <p class="text-center text-sm text-slate-600">{{ tr('Close this page to keep your preferences.') }}</p>
      </template>
    </section>
  </main>
</template>
