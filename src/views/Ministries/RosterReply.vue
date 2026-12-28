<script setup lang="ts">
import { tr } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import { language, setLanguage } from '@/i18n'
import { onMounted, ref } from 'vue'
import { rostersApi, type Invitation, type RosterAnswer } from '@/api/rosters'
import { answerLabel, answerTone, displayDate, isAnswer, options } from './rosterAnswers'

const [initial, token] = window.location.hash.slice(1).split('.')
const choice = ref<RosterAnswer | null>(isAnswer(initial) ? initial : null)
const details = ref<Invitation>()
const state = ref<'loading' | 'ready' | 'saving' | 'done' | 'unavailable' | 'error'>('loading')
const changed = ref(false)
let selected = false
function choose(tag: string) { selected = true; void setLanguage(tag) }

function clearLink() {
  window.history.replaceState(window.history.state, '', window.location.pathname)
}
function failure(error: unknown) {
  const status = (error as {response?: {status?: number}}).response?.status
  if (status === 410 || status === 422 || status === 404) {
    clearLink()
    state.value = 'unavailable'
  } else if (status === 409) {
    changed.value = true
    void preview()
  } else state.value = 'error'
}
async function preview() {
  if (!choice.value || !token) {
    state.value = 'unavailable'
    return
  }
  state.value = 'loading'
  try {
    details.value = await rostersApi.preview(token)
    if (!selected && details.value.displayLocale) await setLanguage(details.value.displayLocale)
    state.value = 'ready'
  } catch (e) { failure(e) }
}
async function confirm() {
  if (state.value !== 'ready' || !details.value || !choice.value || !token) return
  state.value = 'saving'
  try {
    await rostersApi.confirm(token, details.value, choice.value)
    clearLink()
    state.value = 'done'
  } catch (e) { failure(e) }
}
onMounted(preview)
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-slate-50 p-4 text-slate-900">
    <section class="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p class="text-sm font-semibold text-sky-800">{{ tr('Flocki · Roster assignment') }}</p>
      <LanguageChoice :model-value="language" @update:model-value="choose" />
      <p v-if="state === 'loading'" role="status">{{ tr('Checking your invitation…') }}</p>
      <template v-else-if="state === 'unavailable'">
        <h1 class="text-2xl font-semibold">{{ tr('This link is no longer available') }}</h1>
        <p>{{ tr('The invitation may have expired, been replaced or already been answered.') }}</p>
        <a class="font-semibold text-sky-800 underline" href="/my-assignments">{{ tr('Sign in to review or change a response') }}</a>
      </template>
      <template v-else-if="state === 'error'">
        <p role="alert">{{ tr('We couldn’t check your response. Please try again.') }}</p>
        <button type="button" class="app-link-btn" @click="preview">{{ tr('Try again') }}</button>
      </template>
      <template v-else-if="details">
        <h1 class="text-2xl font-semibold" role="status">{{ state === 'done' ? tr('Response saved') : tr('Can you serve?') }}</h1>
        <div class="space-y-1 break-words rounded-xl bg-slate-50 p-4">
          <p class="text-sm font-semibold text-sky-800">{{ displayDate(details.date, true) }} {{ details.time?.slice(0, 5) }}</p>
          <h2 class="text-lg font-semibold">{{ details.label }}</h2>
          <p class="text-sm text-slate-600">{{ [details.ministry, details.team, details.service].filter(Boolean).join(' · ') }}</p>
          <p v-if="details.note" class="whitespace-pre-line break-words pt-2 text-sm text-slate-800"><strong class="block text-xs text-slate-600">{{ tr('Assignment note') }}</strong>{{ details.note }}</p>
        </div>
        <template v-if="state === 'done'">
          <p class="rounded-lg px-3 py-2 font-semibold" :class="answerTone(choice)">{{ answerLabel(choice) }}</p>
          <p class="text-sm text-slate-600">{{ tr('You can close this page. To change your response,') }} <a href="/my-assignments" class="font-semibold text-sky-800 underline">{{ tr('sign in to Flocki') }}</a>.</p>
        </template>
        <form v-else class="space-y-4" @submit.prevent="confirm">
          <p v-if="changed" role="alert" class="text-amber-900">{{ tr('The schedule changed. Please review the new date and time.') }}</p>
          <fieldset :disabled="state === 'saving'" class="space-y-2">
            <legend class="mb-1 text-sm font-medium">{{ tr('Your response') }}</legend>
            <label v-for="option in options" :key="option.value" class="flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-medium"
              :class="choice === option.value ? 'border-sky-600 bg-sky-50' : 'border-slate-200'">
              <input v-model="choice" type="radio" name="response" :value="option.value" class="size-4 accent-sky-700">
              {{ option.action }}
            </label>
          </fieldset>
          <p class="text-sm text-slate-600">{{ tr('You can reply now without signing in. Changes require a Flocki login.') }}</p>
          <button type="submit" class="w-full rounded-lg bg-sky-800 py-3 font-semibold text-white disabled:opacity-60"
            :disabled="state === 'saving'">{{ state === 'saving' ? tr('Saving…') : tr('Confirm response') }}</button>
        </form>
      </template>
    </section>
  </main>
</template>
