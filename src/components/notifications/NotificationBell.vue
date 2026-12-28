<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/vue'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { accessIdentity } from '@/accessSession'
import { axios } from '@/axios'
import { sectionIcons } from '@/components/SectionIconData'

type Notice = { id: number; title: string; section: string; detail: string | null; path: string; createdAt: string; read: boolean }
type Inbox = { items: Notice[]; unreadCount: number; nextBefore: number | null }
type Subscription = { key: string; name: string; description: string; subscribed: boolean }
const notificationIconKinds: Record<string, keyof typeof sectionIcons> = {
  services: 'service', worship: 'song', sermons: 'sermon', calendar: 'event',
  groups: 'group', ministries: 'ministry', people: 'person', 'people flows': 'group',
  'users & access': 'access', access: 'access',
}
function iconFor(section: string, path?: string) {
  if (section === 'Services' && path?.startsWith('/services/templates/')) return sectionIcons.template
  if (section === 'People' && path?.startsWith('/households/')) return sectionIcons.household
  return sectionIcons[notificationIconKinds[section.toLowerCase()] ?? 'generic']
}
const router = useRouter()
const items = ref<Notice[]>([])
const subscriptions = ref<Subscription[]>([])
const unread = ref(0)
const next = ref<number | null>(null)
const tab = ref<'inbox' | 'subscriptions'>('inbox')
const loading = ref(false)
const ready = ref(false)
const subscriptionsReady = ref(false)
const requestError = ref('')
const saving = ref<string | null>(null)
const notificationPollIntervalMs = 5 * 60_000
let timer: number
let generation = 0
let accountGeneration = 0

function activeAccount() { return accessIdentity.value?.user.id }
function activeRequest() {
  const user = activeAccount()
  const account = accountGeneration
  return () => Boolean(user && account === accountGeneration && user === activeAccount())
}
async function loadInbox(older = false, quiet = false) {
  const user = activeAccount()
  if (!user || loading.value) return
  const isCurrent = activeRequest()
  const stamp = ++generation
  if (!quiet) loading.value = true
  try {
    const { data } = await axios.get<Inbox>('/notifications', { params: { before: older ? next.value : undefined } })
    if (stamp !== generation || !isCurrent()) return
    unread.value = data.unreadCount
    if (!quiet || !ready.value || items.value.length <= 20) {
      items.value = older ? [...items.value, ...data.items] : data.items
      next.value = data.nextBefore
      ready.value = true
    }
    if (!quiet) requestError.value = ''
  } catch {
    if (!quiet && stamp === generation && isCurrent()) requestError.value = tr('Couldn’t load notifications. Try again.')
  } finally {
    if (!quiet && isCurrent()) loading.value = false
  }
}
async function openPanel(open: boolean) {
  if (open) return
  tab.value = 'inbox'
  requestError.value = ''
  await loadInbox()
}
async function showSubscriptions() {
  tab.value = 'subscriptions'
  const isCurrent = activeRequest()
  subscriptionsReady.value = false
  requestError.value = ''
  try {
    const { data } = await axios.get<Subscription[]>('/notifications/subscriptions')
    if (isCurrent()) {
      subscriptions.value = data
      subscriptionsReady.value = true
    }
  } catch { if (isCurrent()) requestError.value = tr('Couldn’t load subscriptions. Try again.') }
}
async function toggleSubscription(item: Subscription) {
  if (saving.value) return
  const isCurrent = activeRequest()
  requestError.value = ''
  saving.value = item.key
  try {
    await axios.put('/notifications/subscriptions/' + item.key, null, { params: { enabled: !item.subscribed } })
    if (isCurrent()) item.subscribed = !item.subscribed
  } catch { if (isCurrent()) requestError.value = tr('Couldn’t save that subscription. Try again.') }
  finally { if (isCurrent()) saving.value = null }
}
async function mark(item?: Notice) {
  if (saving.value) return
  const isCurrent = activeRequest()
  requestError.value = ''
  saving.value = 'read'
  ++generation
  try {
    await axios.post(item ? `/notifications/${item.id}/read` : '/notifications/read-all')
    if (!isCurrent()) return
    if (item) {
      if (!item.read) unread.value = Math.max(0, unread.value - 1)
      item.read = true
    } else {
      unread.value = 0
      items.value.forEach(row => { row.read = true })
    }
  } catch { if (isCurrent()) requestError.value = tr('Couldn’t mark as read. Try again.') }
  finally { if (isCurrent()) saving.value = null }
}
async function follow(item: Notice, close: () => void) {
  const isCurrent = activeRequest()
  if (!item.read) await mark(item)
  if (!isCurrent()) return
  close()
  await router.push(item.path)
}
function refresh() { if (!document.hidden && !saving.value) void loadInbox(false, true) }
const date = (value: string) => new Intl.DateTimeFormat(formatLocale.value, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(new Date(value))
watch(() => accessIdentity.value?.user.id, () => {
  ++accountGeneration
  ++generation
  loading.value = false
  saving.value = null
  requestError.value = ''
  tab.value = 'inbox'
  ready.value = false
  subscriptionsReady.value = false
  items.value = []
  subscriptions.value = []
  unread.value = 0
  next.value = null
  refresh()
})
onMounted(() => {
  refresh()
  timer = window.setInterval(refresh, notificationPollIntervalMs)
})
onUnmounted(() => {
  ++accountGeneration
  ++generation
  window.clearInterval(timer)
})
</script>

<template>
  <Popover v-slot="{ open }" class="relative">
    <PopoverButton type="button" :aria-label="unread ? `Notifications, ${unread} unread` : tr('Notifications')"
      class="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100"
      @click="openPanel(open)">
      <svg class="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M10 21H14C14 22.1 13.1 23 12 23S10 22.1 10 21M21 19V20H3V19L5 17V11C5 7.9 7 5.2 10 4.3V4C10 2.9 10.9 2 12 2S14 2.9 14 4V4.3C17 5.2 19 7.9 19 11V17L21 19M17 11C17 8.2 14.8 6 12 6S7 8.2 7 11V18H17V11Z" />
      </svg>
      <span v-if="unread" class="absolute -right-0.5 -top-0.5 rounded-full bg-sky-700 px-1 text-[10px] font-semibold text-white">{{ unread > 99 ? '99+' : unread }}</span>
    </PopoverButton>
    <PopoverPanel v-slot="{ close }" class="fixed inset-x-3 top-[58px] z-20 rounded-xl border bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[440px]">
      <header class="flex items-start justify-between gap-4 px-4 pt-4 pb-3">
        <div><h2 class="text-base font-semibold text-slate-900">{{ tr('Notifications') }}</h2><p class="text-xs text-slate-500">{{ tr('Updates from across Flocki') }}</p></div>
        <button v-if="tab === 'inbox' && unread" class="text-xs font-medium text-sky-700 hover:underline" :disabled="!!saving" @click="mark()">{{ tr('Mark all as read') }}</button>
      </header>
      <div class="flex gap-4 border-b px-4">
        <button class="border-b-2 px-1 py-2 text-sm" :class="tab === 'inbox' ? 'border-sky-600 font-medium text-sky-800' : 'border-transparent text-slate-600'" @click="tab = 'inbox'; loadInbox()">{{ tr('Inbox') }}</button>
        <button class="border-b-2 px-1 py-2 text-sm" :class="tab === 'subscriptions' ? 'border-sky-600 font-medium text-sky-800' : 'border-transparent text-slate-600'" @click="showSubscriptions">{{ tr('Subscriptions') }}</button>
      </div>
      <p v-if="requestError" role="alert" class="px-4 pt-3 text-sm text-rose-700">{{ requestError }}</p>
      <div class="max-h-[min(68dvh,540px)] overflow-y-auto overscroll-contain">
        <template v-if="tab === 'inbox'">
          <p v-if="!ready && !requestError" class="p-5 text-sm text-slate-500" role="status">{{ tr('Loading notifications…') }}</p>
          <div v-else-if="ready && !items.length" class="p-6 text-center">
            <p class="text-sm font-medium text-slate-800">{{ tr('You’re all caught up') }}</p>
            <p class="mt-1 text-xs text-slate-500">{{ tr('Subscribe to a section or watch a service to get updates here.') }}</p>
          </div>
          <ul v-else class="divide-y divide-slate-100">
            <li v-for="item in items" :key="item.id" class="flex items-start gap-2 px-4 py-3" :class="!item.read && 'bg-sky-50/70'">
              <button class="flex min-w-0 flex-1 items-start gap-2.5 text-left" @click="follow(item, close)">
                <span class="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg" :class="iconFor(item.section, item.path).color" aria-hidden="true" data-section-icon>
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path :d="iconFor(item.section, item.path).path" />
                  </svg>
                </span>
                <span class="min-w-0">
                  <span class="block text-xs text-slate-500">{{ item.section }} · {{ date(item.createdAt) }}</span>
                  <span class="block text-sm font-semibold text-slate-900">{{ item.title }}</span>
                  <span v-if="item.detail" class="mt-1 block whitespace-pre-line break-words text-xs leading-relaxed text-slate-600">{{ item.detail }}</span>
                </span>
              </button>
              <button v-if="!item.read" class="shrink-0 rounded px-1 py-1 text-xs text-sky-700 hover:underline" :aria-label="tr('Mark notification as read')" :disabled="!!saving" @click="mark(item)">{{ tr('Mark read') }}</button>
            </li>
          </ul>
          <button v-if="next" class="w-full border-t px-4 py-3 text-sm font-medium text-sky-700" :disabled="loading" @click="loadInbox(true)">{{ tr('Load earlier') }}</button>
        </template>
        <template v-else>
          <p v-if="!subscriptionsReady && !requestError" class="p-5 text-sm text-slate-500" role="status">{{ tr('Loading subscriptions…') }}</p>
          <p v-else-if="subscriptionsReady && !subscriptions.length" class="p-5 text-sm text-slate-500">{{ tr('No subscriptions available with your current access.') }}</p>
          <ul v-else class="divide-y divide-slate-100">
            <li v-for="item in subscriptions" :key="item.key" class="flex items-center justify-between gap-3 px-4 py-3">
              <div class="flex min-w-0 items-start gap-2.5">
                <span class="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg" :class="iconFor(item.key).color" aria-hidden="true" data-section-icon>
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path :d="iconFor(item.key).path" />
                  </svg>
                </span>
                <div class="min-w-0"><p class="text-sm font-semibold text-slate-800">{{ item.name }}</p><p class="text-xs text-slate-500">{{ item.description }}</p></div>
              </div>
              <button class="shrink-0 rounded-md border px-2 py-1 text-xs font-medium" :class="item.subscribed ? 'border-sky-200 bg-sky-50 text-sky-800' : 'text-slate-700'" :aria-pressed="item.subscribed" :aria-label="`Subscribe to ${item.name}`" :disabled="!!saving" @click="toggleSubscription(item)">{{ item.subscribed ? tr('Subscribed') : tr('Subscribe') }}</button>
            </li>
          </ul>
        </template>
      </div>
    </PopoverPanel>
  </Popover>
</template>
