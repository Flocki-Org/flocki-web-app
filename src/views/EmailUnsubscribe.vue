<script setup lang="ts">
import { ref } from 'vue'
import { axios } from '@/axios'

const token = window.location.hash.slice(1)
const state = ref<'ready'|'saving'|'done'|'invalid'|'error'>(token ? 'ready' : 'invalid')

async function unsubscribe() {
  if (!['ready','error'].includes(state.value)) return
  state.value = 'saving'
  try {
    await axios.post('/notification-rules/email-unsubscribe', { token })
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
        <h1 role="status" class="text-2xl font-semibold">You’re unsubscribed</h1>
        <p>All email notifications from this church are off. To turn them back on, open the notification bell in Flocki and select Subscriptions.</p>
      </template>
      <template v-else-if="state === 'invalid'">
        <h1 class="text-2xl font-semibold">This link is invalid</h1>
        <p>Use the link in a recent email or open the notification bell in Flocki and turn off Email notifications under Subscriptions.</p>
      </template>
      <template v-else>
        <h1 class="text-2xl font-semibold">Stop all email notifications?</h1>
        <p>This turns off all notification emails from this church for the account that received this message.</p>
        <p class="text-sm text-slate-600">Your Flocki inbox, Slack notifications and account security emails won’t change.</p>
        <p v-if="state === 'error'" role="alert">We couldn’t confirm your request. Please try again.</p>
        <button type="button" class="w-full rounded-lg bg-sky-800 py-3 font-semibold text-white disabled:opacity-60" :disabled="state === 'saving'" @click="unsubscribe">
          {{ state === 'saving' ? 'Unsubscribing…' : 'Unsubscribe from all' }}
        </button>
        <p class="text-center text-sm text-slate-600">Close this page to keep your preferences.</p>
      </template>
    </section>
  </main>
</template>
