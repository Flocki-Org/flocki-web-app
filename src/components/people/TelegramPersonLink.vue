<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import telegramMark from '@/assets/telegram-mark.svg'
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
const copied = ref(false)
watch(invite, () => { copied.value = false })

async function copyInvite() {
  if (!invite.value) return
  try {
    await navigator.clipboard.writeText(invite.value.deepLink)
    copied.value = true
  } catch {
    notice.value = tr('Select the invitation link and copy it manually.')
  }
}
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
    notice.value = tr('Share this private link. It expires and can be used once.')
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
  if (!window.confirm(tr('Revoke this Telegram link and outstanding Telegram actions?'))) return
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
  <section class="app-panel" aria-labelledby="telegram-link-title">
    <div class="flex flex-wrap items-center justify-between gap-3 app-panel-pad pt-5 pb-4">
      <div class="flex items-center gap-3 min-w-0">
        <img :src="telegramMark" alt="" width="34" height="34" class="shrink-0"/>
        <div><h2 id="telegram-link-title" class="text-base font-semibold text-slate-800">Telegram</h2><p class="text-xs text-slate-500">{{ tr('Private notifications \x26 roster replies') }}</p></div>
      </div>
      <button type="button" class="app-link-btn min-h-10" :disabled="busy || loading" @click="refresh">{{ tr('Refresh status') }}</button>
    </div>
    <div class="app-panel-pad pb-5 space-y-3 text-sm text-slate-700">
      <p v-if="loading" role="status">{{ tr('Loading Telegram status…') }}</p>
      <p v-else-if="unavailable" class="text-slate-600">{{ tr('Telegram linking is not available for this profile.') }}</p>
      <div v-else-if="error && !link" class="space-y-2">
        <p role="alert" class="text-red-700">{{ error }}</p>
        <button type="button" class="app-link-btn" @click="refresh">{{ tr('Try again') }}</button>
      </div>
      <template v-else-if="link">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
            :class="link.state === 'active' ? 'bg-emerald-100 text-emerald-800' : link.state === 'pending' || link.state === 'blocked' ? 'bg-amber-100 text-amber-900' : 'bg-slate-200 text-slate-700'">
            <span class="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true"></span>{{ stateLabel[link.state] || link.state }}
          </span>
          <div v-if="link.displayName || link.username || link.telegramUserId" class="mt-3">
            <p v-if="link.displayName" class="font-semibold text-slate-800 break-words">{{ link.displayName }}</p>
            <p v-if="link.username" class="text-slate-600 break-all">@{{ link.username }}</p>
            <p v-if="link.telegramUserId" class="text-xs text-slate-500">{{ tr('Telegram user ID:') }} {{ link.telegramUserId }}</p>
          </div>
        </div>
        <p v-if="link.state === 'unlinked'" class="text-slate-600">
          {{ tr('A missing Telegram link is normal. This person can still be rostered. Linking does not create a Flocki account.') }}
        </p>
        <p v-else-if="link.state === 'pending'" class="text-slate-600">
          {{ tr('The person started the church bot. Check the Telegram identity with the person before approving or confirming private assignments and notices.') }}
        </p>
        <p v-else-if="link.state === 'opted_out'" class="text-slate-600">
          {{ tr('Notifications are stopped. The link stays in place until it is revoked.') }}
        </p>
        <p v-else-if="link.state === 'blocked'" class="text-amber-800">
          {{ tr('This person blocked the church bot. Ask them to unblock it, then verify the link.') }}
        </p>
        <div v-if="invite" class="rounded-xl border border-sky-200 bg-sky-50 p-3">
          <p class="font-semibold text-sky-900">{{ tr('Private invitation') }}</p>
          <div class="my-2 flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-white p-2">
            <a :href="invite.deepLink" class="min-w-0 flex-1 break-all text-sm font-medium text-sky-800 underline" target="_blank" rel="noopener noreferrer">{{ invite.deepLink }}</a>
            <button type="button" class="app-link-btn shrink-0 min-h-9" @click="copyInvite">{{ copied ? tr('Copied') : tr('Copy link') }}</button>
          </div>
          <p class="text-xs leading-relaxed text-slate-600">{{ tr('Expires') }} {{ new Date(invite.expiresAt).toLocaleString(formatLocale) }}{{ tr('. This link is a private invitation, not proof of identity.') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button v-if="showInvite" type="button" class="rounded-lg bg-sky-700 min-h-10 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-2 disabled:opacity-50" :disabled="busy" @click="createInvite">
            {{ tr('Create invite link') }}
          </button>
          <button v-if="canApprove" type="button" class="rounded-lg bg-sky-700 min-h-10 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-2 disabled:opacity-50" :disabled="busy" @click="approve">
            {{ tr('Approve link') }}
          </button>
          <button v-if="canConfirm" type="button" class="rounded-lg bg-sky-700 min-h-10 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600 focus-visible:outline-offset-2 disabled:opacity-50" :disabled="busy" @click="confirm">
            {{ tr('Confirm my Telegram link') }}
          </button>
          <button v-if="canRevoke" type="button" class="app-danger-btn min-h-10 disabled:opacity-50" :disabled="busy" @click="revoke">
            {{ tr('Revoke link') }}
          </button>
        </div>
        <p v-if="notice" role="status" class="text-emerald-800">{{ notice }}</p>
        <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
      </template>
    </div>
  </section>
</template>
