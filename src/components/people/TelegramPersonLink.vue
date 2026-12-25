<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { telegramApi, telegramError, type TelegramInvite, type TelegramPersonLink } from '@/api/telegram'

const props = defineProps<{
  personId: number
  selfService?: boolean
  canManage?: boolean
}>()

const link = ref<TelegramPersonLink | null>(null)
const invite = ref<TelegramInvite | null>(null)
const loading = ref(true)
const busy = ref(false)
const unavailable = ref(false)
const error = ref('')
const notice = ref('')
let revision = 0
let alive = true

const stateLabel: Record<string, string> = {
  unlinked: 'Not linked',
  pending: 'Waiting for approval',
  active: 'Linked',
  opted_out: 'Notifications stopped',
  blocked: 'Bot blocked',
  revoked: 'Revoked',
}

const canInvite = computed(() => Boolean(props.selfService || props.canManage))
const canApprove = computed(() => Boolean(props.canManage && link.value?.state === 'pending'))
const canConfirm = computed(() => Boolean(props.selfService && link.value?.state === 'pending'))
const canRevoke = computed(() => Boolean(
  (props.selfService || props.canManage) && link.value && !['unlinked', 'revoked'].includes(link.value.state),
))
const showInvite = computed(() => Boolean(
  canInvite.value && link.value && ['unlinked', 'revoked'].includes(link.value.state),
))

async function load(keepInvite = false) {
  const request = ++revision
  const personId = props.personId
  loading.value = true
  unavailable.value = false
  error.value = ''
  if (!keepInvite) {
    invite.value = null
    link.value = null
    notice.value = ''
  }
  try {
    const result = await telegramApi.person(personId)
    if (request === revision && alive) link.value = result
  } catch (err) {
    if (request !== revision || !alive) return
    link.value = null
    const info = telegramError(err, 'Telegram linking is unavailable for this person.')
    if (info.status === 404 || info.status === 403) unavailable.value = true
    else error.value = info.message
  } finally {
    if (request === revision && alive) loading.value = false
  }
}

function refresh() {
  if (!busy.value && !loading.value) void load(true)
}

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await action()
  } catch (err) {
    error.value = telegramError(err).message
  } finally {
    busy.value = false
  }
}

function createInvite() {
  return run(async () => {
    const personId = props.personId
    const result = await telegramApi.invite(personId)
    if (!alive || personId !== props.personId) return
    invite.value = result
    notice.value = 'Share this private link. It expires and can be used once.'
    await load(true)
  })
}

function approve() {
  return run(async () => {
    const personId = props.personId
    const result = await telegramApi.approve(personId)
    if (!alive || personId !== props.personId) return
    link.value = result
    invite.value = null
    notice.value = 'Telegram link approved.'
  })
}

function confirm() {
  return run(async () => {
    const personId = props.personId
    const result = await telegramApi.confirm(personId)
    if (!alive || personId !== props.personId) return
    link.value = result
    invite.value = null
    notice.value = 'Telegram link confirmed.'
  })
}

function revoke() {
  if (!window.confirm('Revoke this Telegram link and outstanding Telegram actions?')) return
  return run(async () => {
    const personId = props.personId
    const result = await telegramApi.revoke(personId)
    if (!alive || personId !== props.personId) return
    link.value = result
    invite.value = null
    notice.value = 'Telegram link revoked.'
  })
}

watch(() => props.personId, () => { void load() }, { immediate: true })
onMounted(() => window.addEventListener('focus', refresh))
onUnmounted(() => { alive = false; revision++; window.removeEventListener('focus', refresh) })
</script>

<template>
  <section class="rounded-lg bg-white relative overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.1)]" aria-labelledby="telegram-link-title">
    <div class="flex items-center app-panel-pad py-6 sm:py-8">
      <h2 id="telegram-link-title" class="grow text-gray-700">Telegram</h2>
      <button type="button" class="app-link-btn" :disabled="busy || loading" @click="refresh">Refresh status</button>
    </div>
    <div class="app-panel-pad pb-6 space-y-3 text-sm text-slate-700">
      <p v-if="loading" role="status">Loading Telegram status…</p>
      <p v-else-if="unavailable" class="text-slate-600">Telegram linking is not available for this profile.</p>
      <div v-else-if="error && !link" class="space-y-2">
        <p role="alert" class="text-red-700">{{ error }}</p>
        <button type="button" class="app-link-btn" @click="refresh">Try again</button>
      </div>
      <template v-else-if="link">
        <p>
          <span class="font-medium">{{ stateLabel[link.state] || link.state }}</span>
          <span v-if="link.displayName" class="text-slate-600"> · {{ link.displayName }}</span>
          <span v-if="link.username" class="text-slate-500"> · @{{ link.username }}</span>
          <span v-if="link.telegramUserId" class="block text-xs text-slate-500">Telegram user ID: {{ link.telegramUserId }}</span>
        </p>
        <p v-if="link.state === 'unlinked'" class="text-slate-600">
          A missing Telegram link is normal. This person can still be rostered. Linking does not create a Flocki account.
        </p>
        <p v-else-if="link.state === 'pending'" class="text-slate-600">
          The person started the church bot. Check the Telegram identity with the person before approving or confirming private assignments and notices.
        </p>
        <p v-else-if="link.state === 'opted_out'" class="text-slate-600">
          Notifications are stopped. The link stays in place until it is revoked.
        </p>
        <p v-else-if="link.state === 'blocked'" class="text-amber-800">
          This person blocked the church bot. Ask them to unblock it, then verify the link.
        </p>
        <p v-if="invite" class="break-all rounded-lg bg-slate-50 p-3">
          <a :href="invite.deepLink" class="font-semibold text-sky-800 underline" target="_blank" rel="noreferrer">{{ invite.deepLink }}</a>
          <span class="mt-1 block text-xs text-slate-500">Expires {{ new Date(invite.expiresAt).toLocaleString() }}. This link is a private invitation, not proof of identity.</span>
        </p>
        <div class="flex flex-wrap gap-2">
          <button v-if="showInvite" type="button" class="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy" @click="createInvite">
            Create invite link
          </button>
          <button v-if="canApprove" type="button" class="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy" @click="approve">
            Approve link
          </button>
          <button v-if="canConfirm" type="button" class="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy" @click="confirm">
            Confirm my Telegram link
          </button>
          <button v-if="canRevoke" type="button" class="app-danger-btn disabled:opacity-50" :disabled="busy" @click="revoke">
            Revoke link
          </button>
        </div>
        <p v-if="notice" role="status" class="text-emerald-800">{{ notice }}</p>
        <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
      </template>
    </div>
  </section>
</template>
