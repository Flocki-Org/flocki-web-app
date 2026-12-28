<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { axios } from '@/axios'

type OpenResult = { status: 'available'; path: string } | { status: 'access_required'; requested: boolean }
type Display = 'loading' | 'blocked' | 'unavailable' | 'error'

const route = useRoute()
const router = useRouter()
const display = ref<Display>('loading')
const requested = ref(false)
const sending = ref(false)
const requestError = ref('')
let revision = 0
const receipt = computed(() => typeof route.params.receipt === 'string' ? route.params.receipt : '')

const accessPath = (value: string) => `/notifications/activity/${encodeURIComponent(value)}`
function statusCode(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status
}

function trustedPath(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')
      || /[\\\u0000-\u0020\u007f]/.test(value)) return false
  try {
    const parsed = new URL(value, window.location.origin)
    const decoded = decodeURIComponent(parsed.pathname)
    return parsed.origin === window.location.origin && !decoded.startsWith('//') && !decoded.includes('\\')
      && !decoded.startsWith('/notifications/activity/')
  } catch {
    return false
  }
}

async function load() {
  const cycle = ++revision
  const token = receipt.value
  display.value = 'loading'
  requested.value = false
  sending.value = false
  requestError.value = ''
  if (!token) {
    display.value = 'unavailable'
    return
  }
  try {
    const { data } = await axios.get<OpenResult>(accessPath(token))
    if (cycle !== revision) return
    if (data.status === 'available') {
      if (!trustedPath(data.path)) {
        display.value = 'unavailable'
        return
      }
      const failure = await router.replace(data.path)
      if (cycle === revision && failure) display.value = 'unavailable'
      return
    }
    if (data.status !== 'access_required') {
      display.value = 'unavailable'
      return
    }
    requested.value = data.requested === true
    display.value = 'blocked'
  } catch (error) {
    if (cycle !== revision) return
    display.value = [403, 404].includes(statusCode(error) ?? 0) ? 'unavailable' : 'error'
  }
}

async function requestAccess() {
  const cycle = revision
  const token = receipt.value
  if (display.value !== 'blocked' || !token || requested.value || sending.value) return
  sending.value = true
  requestError.value = ''
  try {
    const { data } = await axios.post<{ status: 'requested' }>(`${accessPath(token)}/request`)
    if (cycle !== revision) return
    if (data.status !== 'requested') throw new Error(tr('Unexpected permission request response'))
    requested.value = true
  } catch (error) {
    if (cycle !== revision) return
    if ([403, 404].includes(statusCode(error) ?? 0)) display.value = 'unavailable'
    else requestError.value = tr('Could not request access. Try again.')
  } finally {
    if (cycle === revision) sending.value = false
  }
}

watch(receipt, load, { immediate: true })
onBeforeUnmount(() => { revision++ })
</script>

<template>
  <main class="app-page">
    <header class="app-page-header">
      <div>
        <p class="text-sm font-medium text-slate-500">{{ tr('Notifications') }}</p>
        <h1>{{ tr('Activity notification') }}</h1>
      </div>
    </header>
    <div class="app-page-section max-w-2xl">
      <section class="app-panel app-panel-pad space-y-3 py-5">
        <p v-if="display === 'loading'" role="status">{{ tr('Opening notification…') }}</p>
        <p v-else-if="display === 'unavailable'" role="alert">{{ tr('This notification is not available.') }}</p>
        <template v-else-if="display === 'error'">
          <p role="alert">{{ tr('Could not open this notification. Try again.') }}</p>
          <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
        </template>
        <template v-else>
          <h2 class="font-semibold">{{ tr('You don’t have access to this item') }}</h2>
          <p v-if="requested" role="status" class="text-sm text-slate-600">{{ tr('Access requested. An administrator can review your request.') }}</p>
          <template v-else>
            <p class="text-sm text-slate-600">{{ tr('Ask an administrator to review your access.') }}</p>
            <p v-if="requestError" role="alert" class="text-sm text-red-700">{{ requestError }}</p>
            <button type="button"
              class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              :disabled="sending" @click="requestAccess">{{ sending ? tr('Requesting…') : tr('Request access') }}</button>
          </template>
        </template>
      </section>
    </div>
  </main>
</template>
