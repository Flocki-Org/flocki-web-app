<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref } from 'vue'
import { accessApi, accessError, accessLinkParams } from '@/api/access'
import flockiLogo from '@/assets/flocki_logo.jpg'

const { token, reset } = accessLinkParams(window.location.hash)
if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)

const password = ref('')
const confirm = ref('')
const saving = ref(false)
const finished = ref(false)
const error = ref('')
const title = computed(() => reset ? 'Choose a new password' : 'Set up your Flocki access')

async function accept() {
  if (!token || saving.value || finished.value) return
  error.value = ''
  const bytes = new TextEncoder().encode(password.value).length
  if (password.value.length < 12 || bytes > 72) {
    error.value = tr('Use at least 12 characters. If you use accented letters or symbols, keep your password under 72 bytes.')
    return
  }
  if (password.value !== confirm.value) {
    error.value = tr('The passwords don’t match.')
    return
  }
  saving.value = true
  try {
    await accessApi.redeem(token, password.value)
    password.value = ''
    confirm.value = ''
    finished.value = true
  } catch (err) {
    error.value = accessError(err, 'This link could not be used. Ask your administrator for a new link if it has expired.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-slate-50 p-4 sm:p-8">
    <section class="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9" aria-labelledby="access-accept-title">
      <div class="mb-7 flex items-center gap-2.5"><img :src="flockiLogo" class="size-9 rounded-lg" alt=""><span class="font-semibold text-slate-900">Flocki</span></div>
      <p class="text-xs font-semibold uppercase tracking-widest text-indigo-700">{{ tr('Church workspace') }}</p>
      <h1 id="access-accept-title" class="mt-2 text-2xl font-bold text-slate-950">{{ finished ? tr('You’re ready to sign in') : title }}</h1>
      <template v-if="finished">
        <p class="mt-2 text-sm text-slate-600">{{ reset ? tr('Your password was updated. Sign in with your new password.') : tr('Your account is ready. Sign in with the email your administrator invited.') }}</p>
        <RouterLink :to="{ name: 'login' }" class="mt-6 inline-flex rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white">{{ tr('Go to sign in') }}</RouterLink>
      </template>
      <template v-else-if="!token">
        <p class="mt-2 text-sm text-slate-600">{{ tr('The link is missing or incomplete. Open the full link sent by your administrator.') }}</p>
        <RouterLink :to="{ name: 'login' }" class="mt-5 inline-block text-sm font-semibold text-indigo-700">{{ tr('Back to sign in') }}</RouterLink>
      </template>
      <form v-else class="mt-4 space-y-4" @submit.prevent="accept">
        <p class="text-sm text-slate-600">{{ tr('Choose a password with at least 12 characters. This link can only be used once.') }}</p>
        <label class="block text-sm font-semibold text-slate-800">{{ tr('New password') }}<input v-model="password" required minlength="12" type="password" autocomplete="new-password" :disabled="saving" class="app-field mt-1.5"></label>
        <label class="block text-sm font-semibold text-slate-800">{{ tr('Confirm password') }}<input v-model="confirm" required type="password" autocomplete="new-password" :disabled="saving" class="app-field mt-1.5"></label>
        <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{{ error }}</p>
        <button type="submit" :disabled="saving" class="w-full rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">{{ saving ? tr('Saving…') : tr('Save password') }}</button>
      </form>
    </section>
  </main>
</template>
