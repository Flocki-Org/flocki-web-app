<script setup lang="ts">
import { computed, ref } from 'vue'
import flockiLogo from '@/assets/flocki_logo.jpg'

type Issued = {
  slug: string
  admin_email: string
  setup_url: string
  token: string
  expires_in_hours: number
  created: boolean
}

const slug = ref('')
const email = ref('')
const operatorKey = ref('')
const busy = ref(false)
const error = ref('')
const copied = ref(false)
const copyError = ref(false)
const result = ref<Issued | null>(null)
const outputField = ref<HTMLTextAreaElement | null>(null)
const reserved = new Set(['www','admin','slack','api','auth','mail','assets','app','static','cdn','status','health','healthz'])
const validSlug = computed(() => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug.value) && !reserved.has(slug.value))
const handoff = computed(() => result.value ? [
  'Your Flocki church workspace is ready to set up.',
  'Open: ' + result.value.setup_url,
  'Administrator email: ' + result.value.admin_email,
  'Setup token: ' + result.value.token,
  '',
  'Enter the email and token on the setup page, then follow the steps to create your church and first administrator.',
  'The token is single-use and expires 24 hours after it was issued. Keep it private.',
].join('\n') : '')

function clearResult() {
  result.value = null
  copied.value = false
  copyError.value = false
}

async function generate() {
  if (busy.value) return
  error.value = ''
  if (!validSlug.value) {
    error.value = 'Use a lowercase subdomain with letters, numbers and hyphens.'
    return
  }
  if (!email.value.trim() || operatorKey.value.length < 32) {
    error.value = 'Enter the administrator email and your platform operator key.'
    return
  }
  const requestedSlug = slug.value
  const key = operatorKey.value
  operatorKey.value = ''
  clearResult()
  busy.value = true
  try {
    const response = await fetch('/api/platform/provisioning/tokens', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ slug: requestedSlug, admin_email: email.value.trim() }),
    })
    if (!response.ok) {
      if (response.status === 403) error.value = 'The operator key was not accepted. Check your key or platform configuration.'
      else if (response.status === 409) error.value = 'That subdomain is unavailable or was registered concurrently. Check the name and try again.'
      else if (response.status === 422) error.value = 'Check the subdomain and administrator email.'
      else error.value = 'Flocki could not generate a token. Try again later.'
      return
    }
    const data = await response.json() as Partial<Issued>
    if (data.slug !== requestedSlug || data.setup_url !== 'https://' + requestedSlug + '.flocki.cloud/' ||
        typeof data.admin_email !== 'string' || typeof data.token !== 'string' ||
        !/^[A-Za-z0-9_-]{20,200}$/.test(data.token) || data.expires_in_hours !== 24 ||
        typeof data.created !== 'boolean') throw new Error('Invalid response')
    result.value = data as Issued
  } catch {
    error.value = 'Flocki could not generate a token. Check your connection and try again.'
  } finally {
    busy.value = false
  }
}

async function copyHandoff() {
  if (!result.value) return
  copied.value = false
  copyError.value = false
  try {
    await navigator.clipboard.writeText(handoff.value)
    copied.value = true
  } catch {
    copyError.value = true
    outputField.value?.focus()
    outputField.value?.select()
  }
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-900">
    <header class="border-b border-slate-200 bg-white">
      <div class="mx-auto flex max-w-5xl items-center gap-3 px-5 py-4 sm:px-8">
        <img :src="flockiLogo" width="40" height="40" alt="" class="h-10 w-10 rounded-lg object-cover">
        <span class="text-lg font-semibold tracking-tight">Flocki</span>
        <span class="ml-auto rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Platform administration</span>
      </div>
    </header>
    <main class="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
      <div class="mb-8">
        <a href="/" class="text-sm font-medium text-sky-700">← Flocki home</a>
        <div class="mt-5 text-xs font-semibold uppercase tracking-widest text-sky-700">Church onboarding</div>
        <h1 class="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Provision a church</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">Register a church workspace and generate its one-time setup token. Send the setup details privately to the church's first administrator.</p>
      </div>
      <div class="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 class="mb-1 text-lg font-semibold">Workspace details</h2>
          <p class="mb-6 text-sm text-slate-500">You can also generate a token for an existing church that is awaiting setup.</p>
          <form class="space-y-5" @submit.prevent="generate">
            <div>
              <label for="tenant-slug" class="mb-2 block text-sm font-semibold">Church subdomain</label>
              <div class="flex overflow-hidden rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-sky-500">
                <input id="tenant-slug" v-model="slug" :disabled="busy" maxlength="63" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="midrandchapel" class="min-w-0 flex-1 bg-white px-3 py-3 text-sm outline-none" />
                <span class="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-sm text-slate-500">.flocki.cloud</span>
              </div>
              <p class="mt-2 text-xs text-slate-500">Use lowercase letters, numbers or hyphens. This becomes the church's permanent address.</p>
            </div>
            <div>
              <label for="tenant-email" class="mb-2 block text-sm font-semibold">First administrator's email</label>
              <input id="tenant-email" v-model="email" :disabled="busy" required type="email" autocomplete="off" placeholder="admin@church.org" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200" />
              <p class="mt-2 text-xs text-slate-500">Only this email can redeem the generated token.</p>
            </div>
            <div>
              <label for="operator-key" class="mb-2 block text-sm font-semibold">Platform operator key</label>
              <input id="operator-key" v-model="operatorKey" :disabled="busy" required type="password" autocomplete="off" spellcheck="false" placeholder="Enter your private operator key" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200" />
              <p class="mt-2 text-xs text-slate-500">This is your private provisioning key, not the church's setup token. It is cleared when you submit.</p>
            </div>
            <p v-if="error" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{{ error }}</p>
            <button type="submit" :disabled="busy" class="w-full rounded-lg bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:opacity-60">{{ busy ? 'Generating…' : 'Generate setup token' }}</button>
          </form>
        </section>

        <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="handoff-title">
          <h2 id="handoff-title" class="text-lg font-semibold">Setup details</h2>
          <p class="mt-1 text-sm text-slate-500">Copy the details and share them securely with the church administrator.</p>
          <template v-if="result">
            <div role="status" class="mt-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
              <span aria-hidden="true">✓</span>{{ result.created ? 'New workspace registered' : 'Setup token generated' }}
            </div>
            <label for="setup-output" class="mb-2 mt-5 block text-sm font-semibold">Message to send</label>
            <textarea id="setup-output" ref="outputField" :value="handoff" readonly rows="9" spellcheck="false" class="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700" />
            <button type="button" class="mt-4 w-full rounded-lg bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800" @click="copyHandoff">{{ copied ? 'Copied!' : 'Copy setup details' }}</button>
            <p v-if="copied" role="status" class="mt-2 text-sm text-emerald-700">Ready to paste into a private message.</p>
            <p v-if="copyError" role="alert" class="mt-2 text-sm text-slate-600">Clipboard unavailable. Select and copy the message above.</p>
            <button type="button" class="mt-4 text-sm font-medium text-slate-600 underline" @click="clearResult">Clear displayed token</button>
          </template>
          <div v-else class="mt-8 flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-8 py-10 text-center">
            <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 text-sky-700" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 15a5 5 0 1 1 7.8 4.1L12 22H9v-3H6v-3l2-2"/><circle cx="12" cy="10" r="1"/></svg>
            </div>
            <p class="font-semibold">No token generated yet</p>
            <p class="mt-2 text-sm leading-relaxed text-slate-500">Fill in the workspace details to generate the church's secure setup message.</p>
          </div>
          <div class="mt-6 rounded-lg bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <strong class="text-slate-700">24-hour validity.</strong> A token is bound to one church and one email. It cannot activate a church that is already configured. The token is shown only here; no email is sent automatically.
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
