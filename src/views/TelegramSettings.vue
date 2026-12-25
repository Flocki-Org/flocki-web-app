<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { axios } from '@/axios'
import {
  classifyTelegramHealth,
  telegramApi,
  telegramError,
  type TelegramChallenge,
  type TelegramDelivery,
  type TelegramMapping,
  type TelegramStatus,
} from '@/api/telegram'

type GroupOption = { id: number; name: string }
type Tab = 'Connection' | 'Group mapping' | 'Delivery history'

const tab = ref<Tab>('Connection')
const state = ref<TelegramStatus | null>(null)
const loading = ref(true)
const busy = ref(false)
const loadError = ref('')
const loadKind = ref<'configuration' | 'operational' | 'permission' | 'unknown'>('unknown')
const notice = ref('')
const actionError = ref('')
const actionKind = ref<'configuration' | 'operational' | 'permission' | 'unknown'>('unknown')
const token = ref('')
const rotateToken = ref('')
const pendingReplace = ref<'connect' | 'rotate' | null>(null)
watch([token, rotateToken], () => { pendingReplace.value = null })
const testChatId = ref('')
const mappings = ref<TelegramMapping[]>([])
const mappingsError = ref('')
const groups = ref<GroupOption[]>([])
const groupsError = ref('')
const challengeGroupId = ref('')
const challenge = ref<TelegramChallenge | null>(null)
const deliveries = ref<TelegramDelivery[]>([])
const deliveriesError = ref('')
const deliveryStatus = ref('')
const mappedCount = computed(() => mappings.value.filter(item => item.state === 'active').length)
const health = computed(() => classifyTelegramHealth(state.value))
const canManage = computed(() => Boolean(state.value?.manage))
const reconnectRequired = computed(() => state.value?.status === 'connecting' || (state.value?.configured && state.value?.status === 'error' && !state.value?.webhookRegisteredAt))

function formatWhen(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function showActionError(error: unknown, operation?: 'connect' | 'rotate', attemptedToken?: string) {
  const info = telegramError(error)
  actionError.value = info.message
  actionKind.value = info.kind
  if (operation && (info.replaceRequired || info.code === 'foreign_webhook') &&
    (operation === 'rotate' ? rotateToken.value.trim() : token.value.trim()) === attemptedToken) {
    pendingReplace.value = operation
  }
}

async function loadStatus() {
  loading.value = true
  loadError.value = ''
  try {
    state.value = await telegramApi.status()
  } catch (error) {
    state.value = null
    const info = telegramError(error, 'Could not load Telegram settings. Try again.')
    loadError.value = info.message
    loadKind.value = info.kind
  } finally {
    loading.value = false
  }
}

async function loadMappings() {
  mappingsError.value = ''
  try {
    mappings.value = await telegramApi.groups()
  } catch (error) {
    mappings.value = []
    mappingsError.value = telegramError(error, 'Could not load Telegram group mappings.').message
  }
}

async function loadGroups() {
  groupsError.value = ''
  try {
    const rows: GroupOption[] = []
    let page = 1
    while (true) {
      const { data } = await axios.get<{ items?: { id: number; name: string }[]; total?: number }>('/groups', {
        params: { page, page_size: 100, status: 'active' },
      })
      const batch = data.items ?? []
      rows.push(...batch.map(item => ({ id: item.id, name: item.name })))
      if (!batch.length || rows.length >= (data.total ?? rows.length)) break
      page += 1
    }
    groups.value = rows
  } catch {
    groups.value = []
    groupsError.value = 'Could not load Flocki groups for mapping.'
  }
}

async function loadDeliveries() {
  deliveriesError.value = ''
  try {
    deliveries.value = await telegramApi.deliveries(deliveryStatus.value || undefined)
  } catch (error) {
    deliveries.value = []
    deliveriesError.value = telegramError(error, 'Could not load Telegram delivery history.').message
  }
}

async function run(action: () => Promise<void>, operation?: 'connect' | 'rotate', attemptedToken?: string) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  actionError.value = ''
  try {
    await action()
  } catch (error) {
    showActionError(error, operation, attemptedToken)
  } finally {
    busy.value = false
  }
}

function connect(replace = false) {
  const attemptedToken = token.value.trim()
  pendingReplace.value = null
  return run(async () => {
    if (!attemptedToken) return
    state.value = await telegramApi.connect(attemptedToken, replace)
    token.value = ''
    pendingReplace.value = null
    notice.value = 'Telegram bot connected. Delivery stays paused until you enable it.'
  }, 'connect', attemptedToken)
}

function rotate(replace = false) {
  const attemptedToken = rotateToken.value.trim()
  pendingReplace.value = null
  return run(async () => {
    if (!attemptedToken) return
    state.value = await telegramApi.rotate(attemptedToken, replace)
    rotateToken.value = ''
    pendingReplace.value = null
    notice.value = 'Telegram credentials rotated. Outstanding challenges and interactions were revoked.'
  }, 'rotate', attemptedToken)
}

function confirmReplace() {
  if (pendingReplace.value === 'rotate') return rotate(true)
  if (pendingReplace.value === 'connect') return connect(true)
}

function verify() {
  return run(async () => {
    state.value = await telegramApi.verify()
    notice.value = 'Telegram configuration verified.'
  })
}

function enable() {
  return run(async () => {
    state.value = await telegramApi.enable()
    notice.value = 'Telegram delivery enabled.'
  })
}

function disable() {
  return run(async () => {
    state.value = await telegramApi.disable()
    notice.value = 'Telegram delivery paused. New messages and actions are stopped.'
  })
}

function disconnect() {
  if (!window.confirm('Disconnect Telegram, remove the stored bot token, and revoke links and mappings?')) return
  return run(async () => {
    state.value = await telegramApi.disconnect()
    mappings.value = []
    challenge.value = null
    notice.value = 'Telegram disconnected.'
  })
}

function sendTest() {
  const chatId = Number(testChatId.value)
  if (!testChatId.value.trim() || !Number.isSafeInteger(chatId) || chatId === 0) {
    actionError.value = 'Enter a numeric Telegram chat id for the test message.'
    actionKind.value = 'configuration'
    return
  }
  return run(async () => {
    await telegramApi.test(chatId)
    notice.value = 'Test message sent.'
  })
}

function createChallenge() {
  const groupId = Number(challengeGroupId.value)
  if (!groupId) return
  return run(async () => {
    challenge.value = await telegramApi.challenge(groupId)
    notice.value = 'Mapping challenge created. A Telegram administrator must send the command in the group.'
  })
}

function revokeMapping(mapping: TelegramMapping) {
  if (!window.confirm('Revoke this Telegram group mapping?')) return
  return run(async () => {
    await telegramApi.revokeMapping(mapping.id)
    await loadMappings()
    notice.value = 'Group mapping revoked.'
  })
}

function retryDelivery(delivery: TelegramDelivery) {
  return run(async () => {
    await telegramApi.retryDelivery(delivery.id)
    await loadDeliveries()
    notice.value = 'Delivery queued again.'
  })
}

async function openTab(name: Tab) {
  tab.value = name
  notice.value = ''
  actionError.value = ''
  if (name === 'Group mapping') {
    await Promise.all([loadMappings(), loadGroups()])
  }
  if (name === 'Delivery history') await loadDeliveries()
}

function refreshExternal() {
  if (busy.value || loading.value || !canManage.value) return
  if (tab.value === 'Group mapping') void loadMappings()
  if (tab.value === 'Delivery history') void loadDeliveries()
}

onMounted(async () => {
  window.addEventListener('focus', refreshExternal)
  await loadStatus()
  if (state.value?.manage) await loadMappings()
})
onUnmounted(() => window.removeEventListener('focus', refreshExternal))
</script>

<template>
  <main class="app-page">
    <header class="app-page-header">
      <div>
        <p class="text-sm font-medium text-slate-500">
          Settings /
          <RouterLink :to="{ name: 'integrations' }" class="text-sky-700 hover:underline">Integrations</RouterLink>
        </p>
        <h1>Telegram</h1>
        <p class="mt-1 text-sm text-slate-600">
          Connect one church bot, map groups, and review delivery. The bot token is never shown after you submit it.
        </p>
      </div>
    </header>

    <div class="app-page-section max-w-5xl space-y-5">
      <p v-if="loading" role="status">Loading Telegram settings…</p>
      <div v-else-if="loadError" class="rounded-xl border border-red-200 bg-white p-4" role="alert">
        <p class="font-semibold text-red-800">{{ loadKind === 'operational' ? 'Operational error' : loadKind === 'permission' ? 'Permission error' : 'Configuration error' }}</p>
        <p class="mt-1 text-sm text-red-700">{{ loadError }}</p>
        <button type="button" class="app-link-btn mt-3" @click="loadStatus">Try again</button>
      </div>

      <template v-else-if="state">
        <section class="app-panel app-panel-pad py-5 space-y-3">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-semibold text-slate-900">
                {{ state.botDisplayName || state.botUsername || 'No bot connected' }}
              </h2>
              <p class="text-sm text-slate-600">
                {{ health.message }}
                <span v-if="state.botUsername"> · @{{ state.botUsername }}</span>
              </p>
            </div>
            <span class="rounded-full px-2.5 py-1 text-xs font-semibold"
              :class="state.status === 'error' || state.status === 'connecting' ? 'bg-rose-100 text-rose-900' : state.enabled ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'">
              {{ reconnectRequired ? 'Reconnect required' : state.status === 'error' ? 'Needs attention' : state.enabled ? 'Enabled' : state.configured ? 'Paused' : 'Disconnected' }}
            </span>
          </div>
          <dl class="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt class="text-slate-500">Last verification</dt><dd>{{ formatWhen(state.verifiedAt) }}</dd></div>
            <div><dt class="text-slate-500">Webhook registered</dt><dd>{{ formatWhen(state.webhookRegisteredAt) }}</dd></div>
            <div class="sm:col-span-2"><dt class="text-slate-500">Webhook URL</dt><dd class="break-all">{{ state.webhookUrl || '—' }}</dd></div>
            <div><dt class="text-slate-500">Mapped groups</dt><dd>{{ canManage ? mappedCount : '—' }}</dd></div>
            <div><dt class="text-slate-500">Linked people</dt><dd>Manage links on each person profile</dd></div>
          </dl>
          <p v-if="health.kind === 'configuration'" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">
            Configuration error: {{ health.message }}
          </p>
          <p v-else-if="health.kind === 'operational'" class="rounded-lg bg-sky-50 p-3 text-sm text-sky-950" role="alert">
            Operational error: {{ health.message }}
          </p>
        </section>

        <p v-if="!canManage" class="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          You can see whether Telegram is connected. An administrator with integration access can change the bot, mappings, and delivery.
        </p>

        <nav v-if="canManage" class="flex flex-wrap gap-2" aria-label="Telegram settings">
          <button v-for="name in (['Connection', 'Group mapping', 'Delivery history'] as Tab[])" :key="name" type="button"
            class="rounded-lg border px-3 py-2 text-sm font-semibold"
            :class="tab === name ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-700'"
            :aria-pressed="tab === name" @click="openTab(name)">
            {{ name }}
          </button>
        </nav>

        <p v-if="notice" role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{{ notice }}</p>
        <p v-if="actionError" role="alert" class="rounded-lg border p-3 text-sm"
          :class="actionKind === 'operational' ? 'border-sky-200 bg-sky-50 text-sky-950' : 'border-red-200 bg-red-50 text-red-800'">
          {{ actionKind === 'operational' ? 'Operational error: ' : actionKind === 'configuration' ? 'Configuration error: ' : '' }}{{ actionError }}
        </p>

        <section v-if="canManage && tab === 'Connection'" class="app-panel app-panel-pad py-5 space-y-5">
          <div v-if="!state.configured || reconnectRequired" class="space-y-3">
            <h2 class="font-semibold">{{ reconnectRequired ? 'Finish connecting the bot' : 'Connect a bot' }}</h2>
            <p v-if="reconnectRequired" class="text-sm text-amber-800">The previous connection attempt was interrupted. Use the same bot token to reconnect. To switch bots, disconnect first.</p>
            <ol class="list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>Create a bot with BotFather in Telegram and copy the token.</li>
              <li>Paste the token here. Flocki checks the bot, uniqueness, and webhook.</li>
              <li>Enable delivery, then map groups and configure notification rules.</li>
            </ol>
            <label class="block text-sm font-medium">Bot token
              <input v-model="token" name="telegram-token" type="password" autocomplete="off" class="app-field mt-1 w-full" />
            </label>
            <button type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy || !token.trim()" @click="connect()">
              {{ reconnectRequired ? 'Reconnect Telegram' : 'Connect Telegram' }}
            </button>
            <button v-if="state.status === 'connecting'" type="button" class="app-danger-btn ml-2" :disabled="busy" @click="disconnect">Disconnect</button>
          </div>

          <div v-else class="space-y-4">
            <div class="flex flex-wrap gap-2">
              <button type="button" class="app-link-btn" :disabled="busy" @click="verify">Verify</button>
              <button v-if="!state.enabled" type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy" @click="enable">Enable</button>
              <button v-else type="button" class="app-link-btn" :disabled="busy" @click="disable">Disable</button>
              <button type="button" class="app-danger-btn" :disabled="busy" @click="disconnect">Disconnect</button>
            </div>
            <div class="space-y-2">
              <h2 class="font-semibold">Send a test message</h2>
              <p class="text-sm text-slate-600">Telegram must be enabled. Use a private chat id that has already started the bot.</p>
              <div class="flex flex-wrap gap-2">
                <input v-model="testChatId" name="telegram-chat-id" class="app-field" inputmode="numeric" placeholder="Chat id" />
                <button type="button" class="app-link-btn" :disabled="busy || !state.enabled || !testChatId" @click="sendTest">Send test</button>
              </div>
            </div>
            <div class="space-y-2">
              <h2 class="font-semibold">Rotate credentials</h2>
              <p class="text-sm text-slate-600">The new token must belong to the same bot. The previous webhook secret stops working.</p>
              <label class="block text-sm font-medium">New bot token
                <input v-model="rotateToken" name="telegram-rotate-token" type="password" autocomplete="off" class="app-field mt-1 w-full" />
              </label>
              <button type="button" class="app-link-btn" :disabled="busy || !rotateToken.trim()" @click="rotate()">Rotate token</button>
            </div>
          </div>

          <div v-if="pendingReplace" class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
            <p class="font-semibold">This bot already has a webhook.</p>
            <p class="mt-1">Confirm replacement only if this church should take over that bot. Flocki will not delete a webhook that belongs to another configuration unless you confirm.</p>
            <button type="button" class="mt-3 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white" :disabled="busy" @click="confirmReplace">
              Replace foreign webhook
            </button>
          </div>
        </section>

        <section v-if="canManage && tab === 'Group mapping'" class="app-panel app-panel-pad py-5 space-y-4">
          <div class="flex items-center justify-between gap-2"><h2 class="font-semibold">Group mapping</h2><button type="button" class="app-link-btn" :disabled="busy" @click="loadMappings">Refresh mappings</button></div>
          <p class="text-sm text-slate-600">
            Map a Flocki group to a Telegram group or supergroup. Shared chats can include people outside Flocki, so notices stay minimal.
            Telegram membership is not copied into Flocki and does not grant access. Channels are not supported until sender identity can be verified.
          </p>
          <p class="text-sm text-slate-600">
            Use <RouterLink :to="{ name: 'notification-rules' }" class="font-semibold text-sky-800 underline">Notification rules</RouterLink>
            to decide when mapped chats receive a message.
          </p>
          <p v-if="mappingsError" role="alert" class="text-sm text-red-700">{{ mappingsError }}</p>
          <p v-else-if="!mappings.length" class="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">No Telegram groups are mapped yet.</p>
          <ul v-else class="space-y-3" aria-label="Mapped Telegram groups">
            <li v-for="mapping in mappings" :key="mapping.id" class="rounded-lg border border-slate-200 p-3 text-sm">
              <p class="font-medium">{{ mapping.title || 'Telegram chat' }} · {{ mapping.chatType }}</p>
              <p class="text-slate-600">Flocki group {{ mapping.groupId }} · {{ mapping.state }} · verified {{ formatWhen(mapping.verifiedAt) }}</p>
              <button v-if="mapping.state === 'active'" type="button" class="app-danger-btn mt-2" :disabled="busy" @click="revokeMapping(mapping)">Revoke mapping</button>
            </li>
          </ul>
          <div class="space-y-2">
            <h3 class="font-semibold">Start a mapping challenge</h3>
            <p v-if="groupsError" class="text-sm text-red-700">{{ groupsError }}</p>
            <label class="block text-sm font-medium">Flocki group
              <select v-model="challengeGroupId" name="telegram-group" class="app-field mt-1 w-full">
                <option value="">Choose a group</option>
                <option v-for="group in groups" :key="group.id" :value="String(group.id)">{{ group.name }}</option>
              </select>
            </label>
            <button type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy || !challengeGroupId || !state.enabled" @click="createChallenge">
              Create challenge
            </button>
            <p v-if="!state.enabled" class="text-sm text-slate-600">Enable Telegram before mapping a group.</p>
            <div v-if="challenge" class="rounded-lg bg-slate-50 p-3 text-sm">
              <p>{{ challenge.instructions }}</p>
              <p class="mt-2 font-mono break-all">{{ challenge.command }}</p>
              <p class="mt-1 text-xs text-slate-500">Expires {{ formatWhen(challenge.expiresAt) }}. Add the bot to the Telegram group first. A Telegram administrator must send the command.</p>
            </div>
          </div>
        </section>

        <section v-if="canManage && tab === 'Delivery history'" class="app-panel app-panel-pad py-5 space-y-4">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="flex items-center gap-2"><h2 class="font-semibold">Delivery history</h2><button type="button" class="app-link-btn" :disabled="busy" @click="loadDeliveries">Refresh deliveries</button></div>
            <label class="text-sm font-medium">Status
              <select v-model="deliveryStatus" name="delivery-status" class="app-field mt-1" @change="loadDeliveries">
                <option value="">All</option>
                <option value="pending">Pending</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="blocked">Blocked</option>
                <option value="skipped">Skipped</option>
              </select>
            </label>
          </div>
          <p v-if="deliveriesError" role="alert" class="text-sm text-red-700">{{ deliveriesError }}</p>
          <p v-else-if="!deliveries.length" class="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">No Telegram deliveries match this filter.</p>
          <ul v-else class="space-y-3" aria-label="Telegram deliveries">
            <li v-for="delivery in deliveries" :key="delivery.id" class="rounded-lg border border-slate-200 p-3 text-sm">
              <p class="font-medium">{{ delivery.targetKind }} · {{ delivery.status }}</p>
              <p class="text-slate-600">Destination {{ delivery.targetId }} · attempts {{ delivery.attempts }} · {{ formatWhen(delivery.updatedAt) }}</p>
              <p v-if="delivery.lastError" class="mt-1 text-slate-700">{{ delivery.lastError }}</p>
              <button v-if="['failed', 'blocked', 'pending'].includes(delivery.status)" type="button" class="app-link-btn mt-2" :disabled="busy" @click="retryDelivery(delivery)">
                Retry
              </button>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>
