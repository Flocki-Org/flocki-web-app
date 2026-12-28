<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { axios } from '@/axios'
import telegramMark from '@/assets/telegram-mark.svg'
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
const copying = ref(false)
const copied = ref(false)
const mappingLoading = ref(false)
const deliveryLoading = ref(false)
const groupNames = computed(() => new Map(groups.value.map(group => [group.id, group.name])))
const deliveryLabels: Record<string, string> = {
  telegram_dm: 'Direct message', telegram_group: 'Group message',
  telegram_chat: 'Group message', telegram_dm_group: 'Group member DM',
}
const statusLabels: Record<string, string> = {
  pending: 'Pending', sent: 'Sent', failed: 'Failed', blocked: 'Blocked',
  skipped: 'Skipped', obsolete: 'Obsolete', cancelled: 'Cancelled',
  active: 'Active', removed: 'Removed', revoked: 'Revoked',
}
const groupName = (id: number) => groupNames.value.get(id) || `Flocki group ${id}`
const mappedCount = computed(() => mappings.value.filter(item => item.state === 'active').length)
const health = computed(() => classifyTelegramHealth(state.value))
const canManage = computed(() => Boolean(state.value?.manage))
const reconnectRequired = computed(() => state.value?.status === 'connecting' || (state.value?.configured && state.value?.status === 'error' && !state.value?.webhookRegisteredAt))
const connectionLabel = computed(() => reconnectRequired.value ? 'Reconnect required' : state.value?.status === 'error' ? 'Needs attention' : state.value?.enabled ? 'Enabled' : state.value?.configured ? 'Paused' : 'Disconnected')
const connectionTone = computed(() => reconnectRequired.value || state.value?.status === 'error' ? 'warning' : state.value?.enabled ? 'success' : 'neutral')
const setupSteps = computed(() => [
  { get label() { return tr('Connect bot') }, done: !!state.value?.configured && !reconnectRequired.value },
  { get label() { return tr('Enable delivery') }, done: !!state.value?.enabled && !reconnectRequired.value },
  { get label() { return tr('Map groups (optional)') }, done: mappedCount.value > 0 },
])
const statusTone = (status: string) => ['sent', 'active'].includes(status) ? 'success'
  : ['failed', 'blocked'].includes(status) ? 'danger'
  : ['pending'].includes(status) ? 'warning' : 'neutral'
watch(challengeGroupId, () => { challenge.value = null; copied.value = false })

async function copyChallenge() {
  if (!challenge.value || copying.value) return
  copying.value = true
  copied.value = false
  try {
    await navigator.clipboard.writeText(challenge.value.command)
    copied.value = true
  } catch {
    notice.value = tr('Select the mapping command and copy it manually.')
  } finally {
    copying.value = false
  }
}

function formatWhen(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(formatLocale.value)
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
  if (mappingLoading.value) return
  mappingLoading.value = true
  mappingsError.value = ''
  try {
    mappings.value = await telegramApi.groups()
  } catch (error) {
    mappings.value = []
    mappingsError.value = telegramError(error, 'Could not load Telegram group mappings.').message
  } finally {
    mappingLoading.value = false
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
    groupsError.value = tr('Could not load Flocki groups for mapping.')
  }
}

let deliveryRequest = 0
async function loadDeliveries() {
  const request = ++deliveryRequest
  deliveryLoading.value = true
  deliveriesError.value = ''
  try {
    const result = await telegramApi.deliveries(deliveryStatus.value || undefined)
    if (request === deliveryRequest) deliveries.value = result
  } catch (error) {
    if (request === deliveryRequest) {
      deliveries.value = []
      deliveriesError.value = telegramError(error, 'Could not load Telegram delivery history.').message
    }
  } finally {
    if (request === deliveryRequest) deliveryLoading.value = false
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
  if (!window.confirm(tr('Disconnect Telegram, remove the stored bot token, and revoke links and mappings?'))) return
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
    actionError.value = tr('Enter a numeric Telegram chat id for the test message.')
    actionKind.value = 'configuration'
    return
  }
  return run(async () => {
    await telegramApi.test(chatId)
    notice.value = tr('Test message sent.')
  })
}

function createChallenge() {
  const groupId = Number(challengeGroupId.value)
  if (!groupId) return
  return run(async () => {
    const result = await telegramApi.challenge(groupId)
    if (Number(challengeGroupId.value) !== groupId) return
    challenge.value = result
    copied.value = false
    notice.value = tr('Mapping challenge created. A Telegram administrator must send the command in the group.')
  })
}

function revokeMapping(mapping: TelegramMapping) {
  if (!window.confirm(tr('Revoke this Telegram group mapping?'))) return
  return run(async () => {
    await telegramApi.revokeMapping(mapping.id)
    await loadMappings()
    notice.value = tr('Group mapping revoked.')
  })
}

function retryDelivery(delivery: TelegramDelivery) {
  return run(async () => {
    await telegramApi.retryDelivery(delivery.id)
    await loadDeliveries()
    notice.value = tr('Delivery queued again.')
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
  <main class="app-page tg-page">
    <div class="app-page-section tg-shell">
      <div class="tg-breadcrumb">
        <RouterLink :to="{ name: 'integrations' }">{{ tr('Integrations') }}</RouterLink>
        <span aria-hidden="true">/</span><span>Telegram</span>
      </div>
      <header class="tg-header">
        <div class="tg-brand">
          <img :src="telegramMark" alt="" width="48" height="48" />
          <div class="min-w-0">
            <h1>Telegram</h1>
            <p>{{ tr('Connect your church and keep people informed.') }}</p>
          </div>
        </div>
        <span v-if="state && !loading" class="tg-pill" :data-tone="connectionTone">
          <span class="tg-dot" aria-hidden="true"></span>{{ connectionLabel }}
        </span>
      </header>

      <div v-if="loading" class="app-panel tg-skeleton" role="status" :aria-label="tr('Loading Telegram settings')">
        <span class="tg-skeleton-line w-1/3"></span><span class="tg-skeleton-line w-2/3"></span>
        <span class="tg-skeleton-field"></span><span class="tg-skeleton-line w-1/4"></span>
        <span class="sr-only">{{ tr('Loading Telegram settings…') }}</span>
      </div>
      <div v-else-if="loadError" class="app-panel tg-card" role="alert">
        <div class="tg-alert" :data-tone="loadKind === 'operational' ? 'warning' : 'danger'">
          <p class="font-semibold">{{ loadKind === 'operational' ? tr('Operational error') : loadKind === 'permission' ? tr('Permission error') : tr('Configuration error') }}</p>
          <p>{{ loadError }}</p>
        </div>
        <button type="button" class="tg-btn mt-4" @click="loadStatus">{{ tr('Try again') }}</button>
      </div>

      <template v-else-if="state">
        <div v-if="canManage && (!state.configured || !state.enabled || reconnectRequired)" class="app-panel tg-progress">
          <div class="tg-progress-label">{{ tr('Setup checklist') }}</div>
          <ol class="tg-steps" aria-label="Telegram setup progress">
            <li v-for="(step, index) in setupSteps" :key="step.label" :class="{ 'tg-step-done': step.done, 'tg-step-current': !step.done && setupSteps.slice(0, index).every(item => item.done) }">
              <span class="tg-step-number" aria-hidden="true">
                <svg v-if="step.done" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="m5 10 3 3 7-7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <template v-else>{{ index + 1 }}</template>
              </span>
              <span>{{ step.label }}<span v-if="step.done" class="sr-only"> {{ tr('complete') }}</span></span>
            </li>
          </ol>
        </div>

        <nav v-if="canManage" class="tg-tabs" aria-label="Telegram settings">
          <button v-for="name in (['Connection', 'Group mapping', 'Delivery history'] as Tab[])" :key="name" type="button"
            :aria-pressed="tab === name" :class="{ 'tg-tab-active': tab === name }" @click="openTab(name)">
            <svg v-if="name === 'Connection'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 6a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" stroke-linecap="round"/></svg>
            <svg v-else-if="name === 'Group mapping'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>{{ tr(name) }}</span>
          </button>
        </nav>

        <p v-if="notice" role="status" class="tg-alert" data-tone="success">{{ notice }}</p>
        <p v-if="actionError" role="alert" class="tg-alert" :data-tone="actionKind === 'operational' ? 'warning' : 'danger'">
          {{ actionKind === 'operational' ? tr('Operational error: ') : actionKind === 'configuration' ? tr('Configuration error: ') : '' }}{{ actionError }}
        </p>

        <div v-if="!canManage" class="app-panel tg-card">
          <h2>{{ state.botDisplayName || state.botUsername || tr('No bot connected') }}</h2>
          <p class="tg-muted">{{ health.message }}<span v-if="state.botUsername"> · @{{ state.botUsername }}</span></p>
          <p class="tg-alert mt-4" data-tone="neutral">{{ tr('An administrator with integration access can change the bot, mappings, and delivery.') }}</p>
        </div>

        <section v-if="canManage && tab === 'Connection'" class="tg-stack" :aria-busy="busy">
          <div v-if="!state.configured || reconnectRequired" class="app-panel tg-onboarding">
            <div class="tg-card">
              <p class="tg-eyebrow">{{ reconnectRequired ? tr('Connection recovery') : tr('Get started') }}</p>
              <h2>{{ reconnectRequired ? tr('Finish connecting the bot') : tr('Connect a bot') }}</h2>
              <p v-if="reconnectRequired" class="tg-alert mt-4" data-tone="warning">{{ tr('Telegram setup needs attention. Use the same bot token to reconnect, or disconnect to remove the bot.') }}</p>
              <p v-else class="tg-muted mt-2">{{ tr('Use a dedicated Telegram bot for your church. Once connected, Flocki can deliver notifications and roster invitations.') }}</p>
              <form class="tg-form" @submit.prevent="connect()">
                <label for="telegram-bot-token" class="tg-label">{{ tr('Bot token') }}</label>
                <input id="telegram-bot-token" v-model="token" name="telegram-token" type="password" autocomplete="off" spellcheck="false" class="app-field tg-input" :placeholder="tr('Paste your BotFather token')" :disabled="busy" aria-describedby="telegram-token-help" />
                <p id="telegram-token-help" class="tg-help">{{ tr('Your token is stored securely and is never displayed after you connect.') }}</p>
                <div class="tg-actions">
                  <button type="submit" class="tg-btn tg-primary" :disabled="busy || !token.trim()">
                    {{ reconnectRequired ? tr('Reconnect Telegram') : tr('Connect Telegram') }}
                  </button>
                  <button v-if="state.configured" type="button" class="tg-btn tg-danger" :disabled="busy" @click="disconnect">{{ tr('Disconnect') }}</button>
                </div>
              </form>
            </div>
            <aside class="tg-guide">
              <div class="tg-guide-icon"><img :src="telegramMark" alt="" width="32" height="32" /></div>
              <h3>{{ tr('Before you connect') }}</h3>
              <ol class="tg-instructions">
                <li><span>1</span><div><strong>{{ tr('Create a bot with BotFather') }}</strong><p>{{ tr('Open') }} <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer">{{ tr('@BotFather') }}</a> {{ tr('in Telegram and create your church bot with') }} <code>/newbot</code>.</p></div></li>
                <li><span>2</span><div><strong>{{ tr('Copy your bot token') }}</strong><p>{{ tr('Paste the token into Flocki. We’ll verify the bot and register its webhook.') }}</p></div></li>
                <li><span>3</span><div><strong>{{ tr('Choose where to send') }}</strong><p>{{ tr('Enable delivery, link people and map groups, then set your notification rules.') }}</p></div></li>
              </ol>
            </aside>
          </div>

          <template v-else>
            <div class="app-panel">
              <div class="tg-card tg-bot-header">
                <div class="tg-bot"> 
                  <div class="tg-bot-icon"><img :src="telegramMark" alt="" width="35" height="35" /></div>
                  <div class="min-w-0">
                    <p class="tg-eyebrow">{{ tr('Connected bot') }}</p>
                    <h2 class="break-words">{{ state.botDisplayName || state.botUsername || 'Telegram bot' }}</h2>
                    <p v-if="state.botUsername" class="tg-muted break-all">@{{ state.botUsername }}</p>
                  </div>
                </div>
                <button type="button" class="tg-btn" :disabled="busy" @click="verify">{{ tr('Verify') }}</button>
              </div>
              <div class="tg-card tg-delivery-switch">
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <h3>{{ tr('Message delivery') }}</h3>
                    <span class="tg-pill" :data-tone="connectionTone"><span class="tg-dot" aria-hidden="true"></span>{{ connectionLabel }}</span>
                  </div>
                  <p class="tg-muted mt-1">{{ state.status === 'error' ? tr('Verify the connection before resuming delivery.') : state.enabled ? 'Flocki can send messages according to your notification rules.' : tr('No Telegram notifications or actions are sent until you enable delivery.') }}</p>
                </div>
                <button v-if="!state.enabled" type="button" class="tg-btn tg-primary" :disabled="busy || state.status !== 'connected'" @click="enable">{{ tr('Enable') }}</button>
                <button v-else type="button" class="tg-btn" :disabled="busy" @click="disable">{{ tr('Disable') }}</button>
              </div>
              <div v-if="health.kind === 'configuration' || health.kind === 'operational'" class="tg-card pt-0">
                <p class="tg-alert" :data-tone="health.kind === 'operational' ? 'warning' : 'danger'" role="alert">
                  {{ health.kind === 'configuration' ? tr('Configuration error: ') : tr('Operational error: ') }}{{ health.message }}
                </p>
              </div>
            </div>

            <div class="tg-two-col">
              <section class="app-panel tg-card tg-destination">
                <div class="tg-card-heading">
                  <div class="tg-icon-box" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </div>
                  <div><h3>{{ tr('Group destinations') }}</h3><p class="tg-help">{{ mappedCount }} {{ tr('active') }} {{ mappedCount === 1 ? 'mapping' : 'mappings' }}</p></div>
                </div>
                <p class="tg-muted">{{ tr('Connect a Flocki group to a Telegram chat.') }}</p>
                <button type="button" class="tg-btn tg-text" @click="openTab('Group mapping')">{{ tr('Manage group mappings') }} <span aria-hidden="true">→</span></button>
              </section>
              <section class="app-panel tg-card tg-destination">
                <div class="tg-card-heading">
                  <div class="tg-icon-box" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M4 4l2 2m14-2-2 2" stroke-linecap="round"/></svg>
                  </div>
                  <div><h3>{{ tr('Personal notifications') }}</h3><p class="tg-help">{{ tr('Direct messages \x26 roster replies') }}</p></div>
                </div>
                <p class="tg-muted">{{ tr('Invite and approve people from their Flocki profiles.') }}</p>
                <RouterLink :to="{ name: 'notification-rules' }" class="tg-btn tg-text">{{ tr('Notification rules') }} <span aria-hidden="true">→</span></RouterLink>
              </section>
            </div>

            <section class="app-panel tg-card">
              <h3>{{ tr('Send a test message') }}</h3>
              <p class="tg-muted mt-1">{{ tr('Use a private chat ID that has already started the bot.') }}</p>
              <form class="tg-inline-form" @submit.prevent="sendTest">
                <label for="telegram-test-chat" class="tg-label">{{ tr('Telegram chat ID') }}</label>
                <div class="tg-inline-controls">
                  <input id="telegram-test-chat" v-model="testChatId" name="telegram-chat-id" class="app-field tg-input" inputmode="numeric" :placeholder="tr('Enter chat ID')" :disabled="busy || !state.enabled" />
                  <button type="submit" class="tg-btn" :disabled="busy || !state.enabled || state.status !== 'connected' || !testChatId">{{ tr('Send test') }}</button>
                </div>
                <p v-if="!state.enabled" class="tg-help">{{ tr('Enable Telegram delivery to send a test.') }}</p>
              </form>
            </section>

            <details class="app-panel tg-advanced">
              <summary><span><strong>{{ tr('Advanced settings') }}</strong><small>{{ tr('Connection details, credentials and disconnect') }}</small></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke-linecap="round"/></svg></summary>
              <div class="tg-card border-t border-slate-100 space-y-5">
                <dl class="tg-metadata">
                  <div><dt>{{ tr('Last verification') }}</dt><dd>{{ formatWhen(state.verifiedAt) }}</dd></div>
                  <div><dt>{{ tr('Webhook registered') }}</dt><dd>{{ formatWhen(state.webhookRegisteredAt) }}</dd></div>
                  <div class="sm:col-span-2"><dt>{{ tr('Webhook URL') }}</dt><dd class="break-all">{{ state.webhookUrl || '—' }}</dd></div>
                </dl>
                <form class="tg-form border-t border-slate-100 pt-4" @submit.prevent="rotate()">
                  <h3>{{ tr('Rotate credentials') }}</h3>
                  <p class="tg-muted">{{ tr('The new token must belong to the same bot. The previous webhook secret stops working.') }}</p>
                  <label for="telegram-new-token" class="tg-label">{{ tr('New bot token') }}</label>
                  <div class="tg-inline-controls">
                    <input id="telegram-new-token" v-model="rotateToken" name="telegram-rotate-token" type="password" autocomplete="off" class="app-field tg-input" :placeholder="tr('New BotFather token')" :disabled="busy"/>
                    <button type="submit" class="tg-btn" :disabled="busy || !rotateToken.trim()">{{ tr('Rotate token') }}</button>
                  </div>
                </form>
                <div class="tg-disconnect">
                  <div><h3>{{ tr('Disconnect Telegram') }}</h3><p class="tg-muted mt-1">{{ tr('Removes the stored bot token and revokes links and mappings.') }}</p></div>
                  <button type="button" class="tg-btn tg-danger" :disabled="busy" @click="disconnect">{{ tr('Disconnect') }}</button>
                </div>
              </div>
            </details>
          </template>
          <div v-if="pendingReplace" class="tg-alert" data-tone="warning" role="alert">
            <p class="font-semibold">{{ tr('This bot already has a webhook.') }}</p>
            <p class="mt-1">{{ tr('Confirm replacement only if this church should take over the bot. This will replace its existing webhook.') }}</p>
            <button type="button" class="tg-btn tg-primary mt-3" :disabled="busy" @click="confirmReplace">{{ tr('Replace foreign webhook') }}</button>
          </div>
        </section>

        <section v-if="canManage && tab === 'Group mapping'" class="tg-stack" :aria-busy="busy || mappingLoading">
          <div class="app-panel tg-card">
            <div class="tg-section-header">
              <div><h2>{{ tr('Mapped groups') }}</h2><p class="tg-muted mt-1">{{ tr('Choose where group notifications can be delivered.') }}</p></div>
              <button type="button" class="tg-btn" :disabled="busy || mappingLoading" @click="loadMappings">{{ tr('Refresh mappings') }}</button>
            </div>
            <p v-if="mappingsError" role="alert" class="tg-alert mt-4" data-tone="danger">{{ mappingsError }}</p>
            <p v-else-if="mappingLoading && !mappings.length" class="tg-empty" role="status">{{ tr('Loading group mappings…') }}</p>
            <div v-else-if="!mappings.length" class="tg-empty">
              <div class="tg-icon-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3Zm13-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" stroke-linecap="round"/></svg></div>
              <strong>{{ tr('No Telegram groups are mapped yet.') }}</strong><p>{{ tr('Create your first mapping below.') }}</p>
            </div>
            <ul v-else class="tg-list" :aria-label="tr('Mapped Telegram groups')">
              <li v-for="mapping in mappings" :key="mapping.id" class="tg-list-row">
                <div class="tg-list-icon"><img :src="telegramMark" alt="" width="25" height="25"/></div>
                <div class="tg-list-main">
                  <p class="font-semibold text-slate-800 break-words">{{ groupName(mapping.groupId) }} <span class="text-slate-400" aria-hidden="true">→</span> {{ mapping.title || 'Telegram chat' }}</p>
                  <p class="tg-help">{{ mapping.chatType === 'supergroup' ? 'Telegram group' : mapping.chatType }}<span v-if="mapping.threadId"> {{ tr('· Topic') }} {{ mapping.threadId }}</span> {{ tr('· Verified') }} {{ formatWhen(mapping.verifiedAt) }}</p>
                </div>
                <div class="tg-list-actions">
                  <span class="tg-pill" :data-tone="statusTone(mapping.state)">{{ statusLabels[mapping.state] || mapping.state }}</span>
                  <button v-if="mapping.state === 'active'" type="button" class="tg-btn tg-danger tg-small" :disabled="busy" @click="revokeMapping(mapping)">{{ tr('Revoke mapping') }}</button>
                </div>
              </li>
            </ul>
          </div>
          <div class="app-panel tg-onboarding">
            <div class="tg-card">
              <p class="tg-eyebrow">{{ tr('New destination') }}</p>
              <h2>{{ tr('Map a group') }}</h2>
              <p class="tg-muted mt-2">{{ tr('Select a Flocki group to generate a temporary mapping command.') }}</p>
              <p v-if="groupsError" class="tg-alert mt-3" data-tone="danger">{{ groupsError }}</p>
              <div class="tg-form">
                <label for="telegram-map-group" class="tg-label">{{ tr('Flocki group') }}</label>
                <select id="telegram-map-group" v-model="challengeGroupId" name="telegram-group" class="app-field tg-input" :disabled="busy || !state.enabled">
                  <option value="">{{ tr('Choose a group') }}</option>
                  <option v-for="group in groups" :key="group.id" :value="String(group.id)">{{ group.name }}</option>
                </select>
                <p v-if="!state.enabled" class="tg-help">{{ tr('Enable Telegram before mapping a group.') }}</p>
                <button type="button" class="tg-btn tg-primary self-start" :disabled="busy || !challengeGroupId || !state.enabled || state.status !== 'connected'" @click="createChallenge">{{ tr('Create challenge') }}</button>
              </div>
              <div v-if="challenge" class="tg-command mt-4">
                <p class="font-semibold">{{ tr('Your mapping command') }}</p>
                <p class="tg-help mt-1">{{ challenge.instructions }}</p>
                <div class="tg-command-box"><code>{{ challenge.command }}</code><button type="button" class="tg-btn tg-small" :disabled="copying" @click="copyChallenge">{{ copied ? tr('Copied') : tr('Copy') }}</button></div>
                <p class="tg-help">{{ tr('Expires') }} {{ formatWhen(challenge.expiresAt) }}.</p>
              </div>
            </div>
            <aside class="tg-guide">
              <h3>{{ tr('How mapping works') }}</h3>
              <ol class="tg-instructions">
                <li><span>1</span><div><strong>{{ tr('Add the bot to the chat') }}</strong><p>{{ tr('Invite your church bot to the Telegram group.') }}</p></div></li>
                <li><span>2</span><div><strong>{{ tr('Send the mapping command') }}</strong><p>{{ tr('A Telegram administrator must send the command in that group or topic.') }}</p></div></li>
                <li><span>3</span><div><strong>{{ tr('Refresh and configure rules') }}</strong><p>{{ tr('Return here, refresh mappings, then choose when to send under') }} <RouterLink :to="{ name: 'notification-rules' }">{{ tr('Notification rules') }}</RouterLink>.</p></div></li>
              </ol>
              <p class="tg-help border-t border-slate-200 pt-3">{{ tr('Group membership does not grant Flocki access. Shared messages stay minimal. Telegram channels are not supported.') }}</p>
            </aside>
          </div>
        </section>

        <section v-if="canManage && tab === 'Delivery history'" class="app-panel tg-card" :aria-busy="busy || deliveryLoading">
          <div class="tg-section-header">
            <div><h2>{{ tr('Delivery history') }}</h2><p class="tg-muted mt-1">{{ tr('Review recent Telegram notifications and retry eligible deliveries.') }}</p></div>
            <button type="button" class="tg-btn" :disabled="busy || deliveryLoading" @click="loadDeliveries">{{ tr('Refresh deliveries') }}</button>
          </div>
          <div class="tg-filter">
            <label for="telegram-delivery-filter" class="tg-label">{{ tr('Status') }}</label>
            <select id="telegram-delivery-filter" v-model="deliveryStatus" name="delivery-status" class="app-field tg-input" @change="loadDeliveries">
              <option value="">{{ tr('All') }}</option><option value="pending">{{ tr('Pending') }}</option><option value="sent">{{ tr('Sent') }}</option>
              <option value="failed">{{ tr('Failed') }}</option><option value="blocked">{{ tr('Blocked') }}</option><option value="skipped">{{ tr('Skipped') }}</option>
            </select>
          </div>
          <p v-if="deliveriesError" role="alert" class="tg-alert mt-4" data-tone="danger">{{ deliveriesError }}</p>
          <p v-else-if="deliveryLoading" class="tg-empty" role="status">{{ tr('Loading deliveries…') }}</p>
          <div v-else-if="!deliveries.length" class="tg-empty"><strong>{{ tr('No Telegram deliveries match this filter.') }}</strong><p>{{ tr('Messages will appear here once Flocki starts sending.') }}</p></div>
          <ul v-else class="tg-list" aria-label="Telegram deliveries">
            <li v-for="delivery in deliveries" :key="delivery.id" class="tg-list-row">
              <div class="tg-list-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 5h18v12h-9l-5 4v-4H3z" stroke-linejoin="round"/><path d="M7 9h10m-10 4h6" stroke-linecap="round"/></svg></div>
              <div class="tg-list-main">
                <p class="font-semibold text-slate-800">{{ deliveryLabels[delivery.targetKind] || 'Telegram notification' }}</p>
                <p class="tg-help">{{ tr('Destination') }} {{ delivery.targetId }} · {{ delivery.attempts }} {{ delivery.attempts === 1 ? 'attempt' : 'attempts' }} · {{ formatWhen(delivery.updatedAt) }}</p>
                <p v-if="delivery.lastError" class="tg-error-detail">{{ delivery.lastError }}</p>
              </div>
              <div class="tg-list-actions">
                <span class="tg-pill" :data-tone="statusTone(delivery.status)">{{ statusLabels[delivery.status] || delivery.status }}</span>
                <button v-if="['failed', 'blocked', 'pending'].includes(delivery.status)" type="button" class="tg-btn tg-small" :disabled="busy" @click="retryDelivery(delivery)">{{ tr('Retry') }}</button>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
.tg-shell { max-width: 1160px; margin-inline: auto; display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.tg-breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #64748b; }
.tg-breadcrumb a { text-decoration: none; font-weight: 600; }
.tg-breadcrumb a:hover { text-decoration: underline; }
.tg-header, .tg-section-header, .tg-bot-header, .tg-delivery-switch, .tg-disconnect { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tg-brand, .tg-bot, .tg-card-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.tg-brand > img { flex: none; }
.tg-brand p { color: #64748b; font-size: 14px; margin-top: 3px; }
.tg-card { padding: 22px; min-width: 0; }
.tg-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tg-card h3, .tg-guide h3 { font-size: 15px; font-weight: 650; color: #1e293b; }
.tg-card-heading { gap: 11px; }
.tg-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tg-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.tg-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.tg-progress { padding: 14px 20px; display: flex; align-items: center; flex-wrap: wrap; gap: 14px 22px; }
.tg-progress-label { color: #64748b; font-size: 12px; font-weight: 650; flex: none; }
.tg-steps { display: flex; align-items: center; flex: 1; gap: 14px; list-style: none; min-width: 0; margin: 0; padding: 0; }
.tg-steps li { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #64748b; flex: 1; min-width: 0; }
.tg-steps li:not(:last-child)::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; margin-left: 4px; }
.tg-step-number { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 12px; }
.tg-step-done .tg-step-number { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.tg-step-done { color: #334155 !important; }
.tg-step-current .tg-step-number { background: #e0f2fe; border-color: #7dd3fc; color: #075985; }
.tg-step-current { color: #075985 !important; }
.tg-tabs { display: flex; align-items: stretch; gap: 4px; border-bottom: 1px solid #dbe2ea; }
.tg-tabs button { display: flex; align-items: center; gap: 8px; padding: 12px 18px; border-bottom: 2px solid transparent; color: #64748b; font-size: 14px; font-weight: 600; margin-bottom: -1px; transition: background .15s,color .15s; cursor: pointer; }
.tg-tabs button:hover { color: #0369a1; background: #f0f9ff; }
.tg-tabs button.tg-tab-active { color: #0369a1; border-bottom-color: #0284c7; }
.tg-tabs svg { width: 18px; height: 18px; flex: none; }
.tg-stack { display: grid; gap: 16px; min-width: 0; }
.tg-onboarding { display: grid; grid-template-columns: minmax(0,1.35fr) minmax(0,1fr); }
.tg-guide { background: #f8fafc; border-left: 1px solid #e2e8f0; padding: 22px; min-width: 0; }
.tg-guide-icon { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: white; border: 1px solid #e2e8f0; margin-bottom: 12px; }
.tg-instructions { display: grid; gap: 16px; margin: 15px 0 0; padding: 0; list-style: none; }
.tg-instructions li { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; line-height: 1.45; color: #64748b; min-width: 0; }
.tg-instructions li > span { flex: none; display: grid; place-items: center; background: #e0f2fe; color: #0369a1; border-radius: 8px; width: 25px; height: 25px; font-size: 12px; font-weight: 700; }
.tg-instructions strong { display: block; font-weight: 650; color: #334155; margin: 2px 0 3px; }
.tg-instructions code { font-size: 12px; background: #e2e8f0; border-radius: 4px; padding: 1px 4px; }
.tg-form { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; min-width: 0; }
.tg-label { font-size: 13px; color: #334155; font-weight: 650; }
.tg-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.tg-actions, .tg-inline-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tg-inline-controls { margin-top: 0; flex-wrap: nowrap; }
.tg-inline-controls .tg-input { flex: 1; width: auto; }
.tg-inline-form { display: grid; gap: 8px; max-width: 520px; margin-top: 16px; }
.tg-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; text-decoration: none; cursor: pointer; transition: background .15s,border-color .15s; }
.tg-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; color: #1e293b; }
.tg-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tg-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tg-primary:hover:not(:disabled) { background: #075985; border-color: #075985; color: white; }
.tg-primary:disabled { color: white; background: #94a3b8; border-color: #94a3b8; }
.tg-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.tg-danger { color: #b91c1c; border-color: #fecaca; }
.tg-danger:hover:not(:disabled) { color: #991b1b; background: #fef2f2; border-color: #fca5a5; }
.tg-text { border-color: transparent; color: #0369a1; background: transparent; padding-inline: 0; align-self: flex-start; }
.tg-text:hover:not(:disabled) { color: #075985; background: transparent; border-color: transparent; text-decoration: underline; }
.tg-btn:focus-visible, .tg-tabs button:focus-visible, summary:focus-visible { outline: 2px solid #0284c7; outline-offset: 3px; }
.tg-pill { display: inline-flex; align-items: center; flex: none; gap: 6px; border-radius: 999px; padding: 5px 10px; font-size: 11.5px; line-height: 1.2; font-weight: 650; background: #f1f5f9; color: #475569; }
.tg-pill[data-tone="success"] { background: #dcfce7; color: #166534; }
.tg-pill[data-tone="warning"] { background: #fef3c7; color: #92400e; }
.tg-pill[data-tone="danger"] { background: #fee2e2; color: #991b1b; }
.tg-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.tg-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.tg-alert[data-tone="success"] { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
.tg-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.tg-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tg-bot-icon, .tg-list-icon, .tg-icon-box { flex: none; border-radius: 11px; display: grid; place-items: center; width: 44px; height: 44px; background: #f0f9ff; color: #0369a1; }
.tg-icon-box svg, .tg-list-icon svg { width: 21px; height: 21px; }
.tg-list-icon { width: 36px; height: 36px; background: #f8fafc; border: 1px solid #e2e8f0; }
.tg-delivery-switch { border-top: 1px solid #e2e8f0; background: #fbfdff; }
.tg-delivery-switch > div { flex: 1; min-width: 0; }
.tg-two-col { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px; }
.tg-destination { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.tg-destination .tg-text { margin-top: auto; }
.tg-advanced summary { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 18px 22px; cursor: pointer; list-style: none; color: #334155; font-size: 14px; }
.tg-advanced summary::-webkit-details-marker { display: none; }
.tg-advanced summary small { display: block; color: #64748b; margin-top: 3px; font-size: 12px; }
.tg-advanced[open] summary svg { transform: rotate(180deg); }
.tg-metadata { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; font-size: 13px; }
.tg-metadata dt { color: #64748b; margin-bottom: 3px; font-size: 12px; }
.tg-metadata dd { color: #334155; font-weight: 550; }
.tg-disconnect { border-top: 1px solid #fee2e2; padding-top: 16px; }
.tg-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.tg-empty strong { color: #334155; font-size: 14px; }
.tg-empty .tg-icon-box { margin-bottom: 5px; }
.tg-list { display: grid; list-style: none; padding: 0; margin-top: 14px; }
.tg-list-row { display: flex; align-items: flex-start; gap: 12px; padding: 16px 0; border-top: 1px solid #e2e8f0; font-size: 13px; }
.tg-list-main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tg-list-main .tg-help { margin-top: 4px; }
.tg-list-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.tg-command { border: 1px solid #bae6fd; background: #f0f9ff; padding: 14px; border-radius: 10px; color: #0c4a6e; font-size: 13px; }
.tg-command-box { display: flex; align-items: center; gap: 8px; background: white; border: 1px solid #bae6fd; padding: 8px; border-radius: 7px; margin-block: 10px; }
.tg-command-box code { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tg-filter { display: flex; align-items: center; gap: 10px; margin-top: 18px; max-width: 240px; }
.tg-filter select { flex: 1; }
.tg-error-detail { margin-top: 7px; color: #991b1b; background: #fef2f2; padding: 6px 9px; border-radius: 5px; overflow-wrap: anywhere; }
.tg-skeleton { padding: 24px; display: grid; gap: 12px; }
.tg-skeleton-line, .tg-skeleton-field { display: block; background: #e2e8f0; height: 16px; border-radius: 6px; animation: tg-pulse 1.5s infinite alternate; }
.tg-skeleton-field { height: 44px; margin-top: 12px; }
@keyframes tg-pulse { to { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .tg-skeleton-line,.tg-skeleton-field { animation: none; } }
@media (max-width: 700px) {
  .tg-shell { gap: 14px; }
  .tg-brand > img { width: 40px; height: 40px; }
  .tg-brand { gap: 10px; }
  .tg-brand p { font-size: 13px; }
  .tg-header { gap: 10px; }
  .tg-card, .tg-guide { padding: 17px; }
  .tg-onboarding, .tg-two-col { grid-template-columns: minmax(0,1fr); }
  .tg-guide { border-top: 1px solid #e2e8f0; border-left: 0; }
  .tg-progress { padding: 13px; gap: 10px; align-items: stretch; flex-direction: column; }
  .tg-steps { gap: 9px; }
  .tg-steps li { flex-direction: column; align-items: flex-start; gap: 6px; font-size: 11px; }
  .tg-steps li::after { display: none; }
  .tg-tabs { gap: 0; }
  .tg-tabs button { flex: 1; flex-direction: column; justify-content: center; gap: 5px; padding: 10px 3px; font-size: 11.5px; text-align: center; }
  .tg-tabs svg { width: 17px; height: 17px; }
  .tg-delivery-switch { align-items: stretch; flex-direction: column; }
  .tg-actions .tg-btn { flex: 1; }
  .tg-inline-controls { flex-wrap: wrap; }
  .tg-inline-controls .tg-input { flex: 1 1 100%; }
  .tg-inline-controls .tg-btn { width: 100%; }
  .tg-input { font-size: 16px; }
  .tg-advanced summary { padding: 16px 17px; }
  .tg-list-row { display: grid; grid-template-columns: 34px minmax(0,1fr); gap: 9px; }
  .tg-list-actions { grid-column: 2; justify-content: flex-start; }
  .tg-section-header { align-items: flex-start; }
}
</style>
