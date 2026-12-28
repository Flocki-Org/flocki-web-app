<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref } from 'vue'
import flockiLogo from '@/assets/flocki_logo.jpg'

type Issued = {
  slug: string
  admin_email: string
  setup_url: string
  token: string
  expires_in_hours: number
  created: boolean
  is_demo: boolean
  tenant_id: string
  cleanup_pending?: boolean
  cleanup_state?: string | null
}

const mode = ref<'provision' | 'manage'>('provision')
const isDemo = ref(false)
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
const slugValid = (value: string) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value) && !reserved.has(value)
const validSlug = computed(() => slugValid(slug.value))
const uuidValid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
const manageSlug = ref('')
const inspectKey = ref('')
const rotationKey = ref('')
const rotationEmail = ref('')
const confirmation = ref('')
const keepDemo = ref<boolean | null>(null)
const inspected = ref<{slug: string; tenant_id: string; status: string; is_demo: boolean} | null>(null)
const canRotate = computed(() => inspected.value?.is_demo === true && ['active', 'pending_setup', 'suspended'].includes(inspected.value.status) && inspected.value.slug === manageSlug.value)
const rotateReady = computed(() => canRotate.value && confirmation.value === inspected.value?.slug && keepDemo.value !== null && !!rotationEmail.value.trim() && rotationKey.value.length >= 32)
function invalidateInspection() { inspected.value = null; confirmation.value = ''; keepDemo.value = null; rotationKey.value = '' }
function switchMode(next: 'provision' | 'manage') {
  if (busy.value) return
  mode.value = next; error.value = ''; clearResult(); invalidateInspection(); operatorKey.value = ''; inspectKey.value = ''; rotationEmail.value = ''
}
async function request(path: string, key: string, payload: object) {
  return fetch(path, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(payload) })
}
async function acceptInvitation(response: Response, requestedSlug: string, requestedDemo: boolean, oldId?: string) {
  const data = await response.json() as Partial<Issued>
  if (data.slug !== requestedSlug || data.setup_url !== 'https://' + requestedSlug + '.flocki.cloud/' ||
      typeof data.admin_email !== 'string' || typeof data.token !== 'string' ||
      !/^[A-Za-z0-9_-]{20,200}$/.test(data.token) || data.expires_in_hours !== 24 ||
      typeof data.created !== 'boolean' || data.is_demo !== requestedDemo || !uuidValid(data.tenant_id) || data.tenant_id === oldId || data.cleanup_pending === true || (oldId !== undefined && data.cleanup_state !== "complete")) throw new Error(tr('Invalid response'))
  result.value = data as Issued
}
async function inspect() {
  if (busy.value) return
  error.value = ''; clearResult(); invalidateInspection()
  if (!slugValid(manageSlug.value) || inspectKey.value.length < 32) { error.value = tr('Enter a valid church subdomain and platform operator key.'); return }
  const requestedSlug = manageSlug.value; const key = inspectKey.value; inspectKey.value = ''; busy.value = true
  try {
    const response = await request('/api/platform/demo/inspect', key, { slug: requestedSlug })
    if (!response.ok) { error.value = response.status === 403 ? tr('The operator key was not accepted.') : tr('Could not inspect this workspace. Check the subdomain and try again.'); return }
    const data = await response.json()
    if (data.slug !== requestedSlug || typeof data.is_demo !== 'boolean' || !uuidValid(data.tenant_id) || !['active', 'pending_setup', 'suspended', 'archived'].includes(data.status)) throw new Error(tr('Invalid response'))
    inspected.value = { slug: data.slug, tenant_id: data.tenant_id, status: data.status, is_demo: data.is_demo }
  } catch { error.value = tr('Could not inspect this workspace. Please try again.') } finally { busy.value = false }
}
async function rotate() {
  if (busy.value || !rotateReady.value || !inspected.value || keepDemo.value === null) return
  const { slug: requestedSlug, tenant_id: oldId } = inspected.value; const key = rotationKey.value; const requestedDemo = keepDemo.value
  const payload = { slug: requestedSlug, expected_tenant_id: oldId, admin_email: rotationEmail.value.trim(), confirmation: confirmation.value, keep_demo: requestedDemo }
  rotationKey.value = ''; busy.value = true; error.value = ''; clearResult()
  try {
    const response = await request('/api/platform/demo/rotate', key, payload)
    if (!response.ok) { error.value = response.status === 409 ? tr('The workspace has changed, or is no longer eligible to rotate. Inspect it again before taking any action.') : response.status === 403 ? tr('The operator key was not accepted.') : tr('The reset could not be confirmed. The old workspace may be suspended while cleanup is pending. Inspect it again and retry only if eligible.'); return }
    await acceptInvitation(response, requestedSlug, requestedDemo, oldId)
  } catch { error.value = tr('The reset could not be confirmed. The old workspace may be suspended while cleanup is pending. Inspect it again and retry only if eligible.') } finally { busy.value = false; invalidateInspection(); rotationEmail.value = '' }
}
const handoff = computed(() => result.value ? [
  'Your Flocki church workspace is ready to set up.',
  ...(result.value.is_demo ? ['This is a demo workspace with sample data. Do not enter real church records.'] : []),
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
    error.value = tr('Use a lowercase subdomain with letters, numbers and hyphens.')
    return
  }
  if (!email.value.trim() || operatorKey.value.length < 32) {
    error.value = tr('Enter the administrator email and your platform operator key.')
    return
  }
  const requestedSlug = slug.value
  const requestedDemo = isDemo.value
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
      body: JSON.stringify({ slug: requestedSlug, admin_email: email.value.trim(), is_demo: requestedDemo }),
    })
    if (!response.ok) {
      if (response.status === 403) error.value = tr('The operator key was not accepted. Check your key or platform configuration.')
      else if (response.status === 409) error.value = tr('That subdomain is unavailable or its existing setup has a different demo setting. Use the original setting for an existing invitation, or inspect a demo workspace below.')
      else if (response.status === 422) error.value = tr('Check the subdomain and administrator email.')
      else error.value = 'Flocki could not generate a token. Try again later.'
      return
    }
    await acceptInvitation(response, requestedSlug, requestedDemo)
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
        <span class="ml-auto rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{{ tr('Platform administration') }}</span>
      </div>
    </header>
    <main class="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
      <div class="mb-8">
        <a href="/" class="text-sm font-medium text-sky-700">{{ tr('← Flocki home') }}</a>
        <div class="mt-5 text-xs font-semibold uppercase tracking-widest text-sky-700">{{ tr('Church onboarding') }}</div>
        <h1 class="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{{ mode === 'provision' ? tr('Provision a church') : tr('Manage demo workspace') }}</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">{{ mode === 'provision' ? tr('Register a church workspace and generate its one-time setup token. Send the setup details privately to the church administrator.') : tr('Verify a demo tenant, then reset it to a fresh demo or convert it to a clean real workspace.') }}</p>
      </div>
      <div class="mb-6 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        <button type="button" :disabled="busy" :aria-pressed="mode === 'provision'" class="rounded-lg px-4 py-2.5 text-sm font-semibold" :class="mode === 'provision' ? 'bg-sky-700 text-white' : 'text-slate-700 hover:bg-slate-100'" @click="switchMode('provision')">{{ tr('Provision a church') }}</button>
        <button type="button" :disabled="busy" :aria-pressed="mode === 'manage'" class="rounded-lg px-4 py-2.5 text-sm font-semibold" :class="mode === 'manage' ? 'bg-sky-700 text-white' : 'text-slate-700 hover:bg-slate-100'" @click="switchMode('manage')">{{ tr('Manage demo workspace') }}</button>
      </div>
      <div class="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section v-if="mode === 'provision'" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 class="mb-1 text-lg font-semibold">{{ tr('Workspace details') }}</h2>
          <p class="mb-6 text-sm text-slate-500">{{ tr('You can also generate a token for an existing church that is awaiting setup.') }}</p>
          <form class="space-y-5" @submit.prevent="generate">
            <div>
              <label for="tenant-slug" class="mb-2 block text-sm font-semibold">{{ tr('Church subdomain') }}</label>
              <div class="flex overflow-hidden rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-sky-500">
                <input id="tenant-slug" v-model="slug" :disabled="busy" maxlength="63" required autocomplete="off" autocapitalize="none" spellcheck="false" :placeholder="tr('midrandchapel')" class="min-w-0 flex-1 bg-white px-3 py-3 text-sm outline-none" />
                <span class="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-sm text-slate-500">{{ tr('.flocki.cloud') }}</span>
              </div>
              <p class="mt-2 text-xs text-slate-500">{{ tr('Use lowercase letters, numbers or hyphens. This becomes the church\'s permanent address.') }}</p>
            </div>
            <div>
              <label for="tenant-email" class="mb-2 block text-sm font-semibold">{{ tr('First administrator\'s email') }}</label>
              <input id="tenant-email" v-model="email" :disabled="busy" required type="email" autocomplete="off" placeholder="admin@church.org" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200" />
              <p class="mt-2 text-xs text-slate-500">{{ tr('Only this email can redeem the generated token.') }}</p>
            </div>
            <div>
              <label for="operator-key" class="mb-2 block text-sm font-semibold">{{ tr('Platform operator key') }}</label>
              <input id="operator-key" v-model="operatorKey" :disabled="busy" required type="password" autocomplete="off" spellcheck="false" :placeholder="tr('Enter your private operator key')" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200" />
              <p class="mt-2 text-xs text-slate-500">{{ tr('This is your private provisioning key, not the church\'s setup token. It is cleared when you submit.') }}</p>
            </div>
            <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
              <input id="load-demo-data" v-model="isDemo" :disabled="busy" type="checkbox" class="mt-1 size-5 accent-sky-700">
              <span><span class="block text-sm font-semibold text-sky-900">{{ tr('Load comprehensive demo data') }}</span><span class="mt-1 block text-xs leading-relaxed text-sky-800">{{ tr('Enable all ministries and populate the workspace with fictional sample data during setup. Demo data can later be permanently wiped and the church address reused with a fresh invitation.') }}</span></span>
            </label>
            <p v-if="error" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{{ error }}</p>
            <button type="submit" :disabled="busy" class="w-full rounded-lg bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:opacity-60">{{ busy ? tr('Generating…') : tr('Generate setup token') }}</button>
          </form>
        </section>

        <section v-else class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 class="mb-1 text-lg font-semibold">{{ tr('Manage demo workspace') }}</h2>
          <p class="mb-5 text-sm leading-relaxed text-slate-600">{{ tr('Inspect the workspace first to verify it is explicitly marked as demo. Real workspaces cannot be reset or converted here.') }}</p>
          <form id="inspect-demo" class="space-y-4" @submit.prevent="inspect">
            <label for="manage-slug" class="block text-sm font-semibold">{{ tr('Church subdomain') }}</label>
            <div class="flex overflow-hidden rounded-lg border border-slate-300">
              <input id="manage-slug" v-model="manageSlug" :disabled="busy" maxlength="63" required autocomplete="off" spellcheck="false" class="min-w-0 flex-1 px-3 py-3 text-sm" @input="invalidateInspection(); clearResult()">
              <span class="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-sm text-slate-500">{{ tr('.flocki.cloud') }}</span>
            </div>
            <label for="inspect-key" class="block text-sm font-semibold">{{ tr('Platform operator key') }}</label>
            <input id="inspect-key" v-model="inspectKey" :disabled="busy" required type="password" autocomplete="off" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm">
            <button type="submit" :disabled="busy" class="w-full rounded-lg border border-sky-700 px-4 py-3 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-60">{{ tr('Inspect workspace') }}</button>
          </form>
          <div v-if="inspected" class="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4" role="status">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong>{{ inspected.slug }}{{ tr('.flocki.cloud') }}</strong>
              <span class="rounded-full px-3 py-1 text-xs font-semibold" :class="inspected.is_demo ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'">{{ inspected.is_demo ? tr('Demo') : tr('Real') }}</span>
            </div>
            <p class="mt-2 text-xs text-slate-600">{{ tr('Status:') }} {{ inspected.status.replace('_', ' ') }}</p>
            <p v-if="inspected.is_demo && inspected.status === 'suspended'" class="mt-2 text-sm text-amber-800">{{ tr('This demo workspace is suspended. It cannot be accessed while cleanup is pending. You can retry the wipe below.') }}</p>
            <p v-if="!canRotate" class="mt-2 text-sm text-slate-700">{{ tr('This workspace is not eligible for reset or conversion.') }}</p>
          </div>
          <form v-if="canRotate" id="rotate-demo" class="mt-6 space-y-4 border-t border-slate-200 pt-5" @submit.prevent="rotate">
            <div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <strong class="block">{{ tr('Permanent data wipe') }}</strong>
              <p class="mt-1 leading-relaxed">{{ tr('All demo data, including any edits, accounts and uploaded media, will be permanently removed. The church hostname stays the same, but a new tenant ID and a fresh setup invitation are required. Existing sessions will no longer work. This cannot be undone.') }}</p>
            </div>
            <fieldset class="space-y-2" :disabled="busy">
              <legend class="mb-2 text-sm font-semibold">{{ tr('Choose what comes next') }}</legend>
              <label class="flex items-start gap-3 rounded-lg border border-slate-200 p-3"><input v-model="keepDemo" type="radio" :value="true" class="mt-1 accent-sky-700"><span><strong class="block text-sm">{{ tr('Reset demo') }}</strong><span class="text-xs text-slate-600">{{ tr('Create a fresh demo workspace with sample data.') }}</span></span></label>
              <label class="flex items-start gap-3 rounded-lg border border-slate-200 p-3"><input v-model="keepDemo" type="radio" :value="false" class="mt-1 accent-sky-700"><span><strong class="block text-sm">{{ tr('Convert to real workspace') }}</strong><span class="text-xs text-slate-600">{{ tr('Start with a clean workspace without sample data.') }}</span></span></label>
            </fieldset>
            <label for="rotate-email" class="block text-sm font-semibold">{{ tr('New administrator email') }}</label>
            <input id="rotate-email" v-model="rotationEmail" :disabled="busy" required type="email" autocomplete="off" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm">
            <label for="confirm-slug" class="block text-sm font-semibold">{{ tr('Type') }} {{ inspected?.slug }} {{ tr('to confirm permanent deletion') }}</label>
            <input id="confirm-slug" v-model="confirmation" :disabled="busy" required autocomplete="off" spellcheck="false" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm">
            <label for="rotate-key" class="block text-sm font-semibold">{{ tr('Re-enter platform operator key') }}</label>
            <input id="rotate-key" v-model="rotationKey" :disabled="busy" required type="password" autocomplete="off" class="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm">
            <button type="submit" :disabled="busy || !rotateReady" class="w-full rounded-lg bg-red-700 px-4 py-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">{{ busy ? tr('Working…') : keepDemo === false ? tr('Permanently wipe and convert') : tr('Permanently wipe and reset') }}</button>
          </form>
          <p v-if="error" role="alert" class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{{ error }}</p>
        </section>

        <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="handoff-title">
          <h2 id="handoff-title" class="text-lg font-semibold">{{ tr('Setup details') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ tr('Copy the details and share them securely with the church administrator.') }}</p>
          <template v-if="result">
            <div role="status" class="mt-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
              <span aria-hidden="true">✓</span>{{ mode === 'manage' ? tr('Fresh workspace invitation generated') : result.created ? tr('New workspace registered') : tr('Setup token generated') }}
            </div>
            <label for="setup-output" class="mb-2 mt-5 block text-sm font-semibold">{{ tr('Message to send') }}</label>
            <textarea id="setup-output" ref="outputField" :value="handoff" readonly rows="9" spellcheck="false" class="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700" />
            <button type="button" class="mt-4 w-full rounded-lg bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800" @click="copyHandoff">{{ copied ? tr('Copied!') : tr('Copy setup details') }}</button>
            <p v-if="copied" role="status" class="mt-2 text-sm text-emerald-700">{{ tr('Ready to paste into a private message.') }}</p>
            <p v-if="copyError" role="alert" class="mt-2 text-sm text-slate-600">{{ tr('Clipboard unavailable. Select and copy the message above.') }}</p>
            <button type="button" class="mt-4 text-sm font-medium text-slate-600 underline" @click="clearResult">{{ tr('Clear displayed token') }}</button>
          </template>
          <div v-else class="mt-8 flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-8 py-10 text-center">
            <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 text-sky-700" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 15a5 5 0 1 1 7.8 4.1L12 22H9v-3H6v-3l2-2"/><circle cx="12" cy="10" r="1"/></svg>
            </div>
            <p class="font-semibold">{{ tr('No token generated yet') }}</p>
            <p class="mt-2 text-sm leading-relaxed text-slate-500">{{ tr('Fill in the workspace details to generate the church\'s secure setup message.') }}</p>
          </div>
          <div class="mt-6 rounded-lg bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <strong class="text-slate-700">{{ tr('24-hour validity.') }}</strong> {{ tr('A token is bound to one church and one email. It cannot activate a church that is already configured. The token is shown only here; no email is sent automatically.') }}
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
