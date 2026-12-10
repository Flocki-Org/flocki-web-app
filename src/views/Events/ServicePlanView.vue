<script setup lang="ts">
import { songTitle } from '@/utils/songTitle'
import SongBookletDownloads from '@/components/worship/SongBookletDownloads.vue'
import { bookletEntries } from '@/components/worship/songBooklet'
import ServiceLeaderPicker from '@/components/ServiceLeaderPicker.vue'
import type { RosterPerson } from '@/api/ministryRosters'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { eventsApi, itemPayload, namedTemplatesApi, type NamedTemplate, type NamedTemplateSummary, type Plan, type PlanItem, type PlanItemType } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { PLAN_ITEM_TYPES, formatTime, planItemLabel, timeRange } from '@/utils/events'

import { missingSongNumbers, songNeedsTitle } from './planSongValidation'

const props = defineProps<{ template?: boolean; namedTemplate?: boolean }>()
const route = useRoute()
const router = useRouter()
const namedTemplateId = computed(() => route.params.templateId ? String(route.params.templateId) : null)
const isTemplate = computed(() => props.template || props.namedTemplate)
const templateName = ref('')
const serviceLeader = ref<RosterPerson | null>(null)
const nameForCopy = ref('')
const templatePanel = ref<'pick' | 'save' | null>(null)
const templateChoices = ref<NamedTemplateSummary[]>([])
const selectedTemplate = ref<NamedTemplate | null>(null)
const templateBusy = ref(false)
const templateError = ref('')
const appliedNamedTemplate = ref('')
let templateRequest = 0

async function showTemplates() {
  if (!canCreateFromTemplate.value) return
  templatePanel.value = 'pick'
  templateChoices.value = []
  await loadTemplateChoice()
}

async function loadTemplateChoice(id?: number) {
  const request = ++templateRequest
  selectedTemplate.value = null
  templateError.value = ''
  templateBusy.value = true
  try {
    if (id) {
      const selected = await namedTemplatesApi.get(id)
      if (request === templateRequest) selectedTemplate.value = selected
    } else {
      const choices = await namedTemplatesApi.list()
      if (request === templateRequest) templateChoices.value = choices
    }
  } catch (err) {
    if (request === templateRequest) templateError.value = detail(err, "Couldn't load templates.")
  } finally {
    if (request === templateRequest) templateBusy.value = false
  }
}

function closeTemplatePanel() {
  ++templateRequest
  templatePanel.value = null
  selectedTemplate.value = null
  templateError.value = ''
  templateBusy.value = false
}

function applyTemplate() {
  const selected = selectedTemplate.value
  if (!selected || !selected.items.length || saving.value || !canCreateFromTemplate.value) return
  appliedNamedTemplate.value = selected.name
  items.value = selected.items.map(blankItem)
  status.value = 'draft'
  openId.value = null
  closeTemplatePanel()
  notice.value = 'Template loaded.'
}

async function saveCopyAsTemplate() {
  const name = nameForCopy.value.trim()
  if (!name || !items.value.length || templateBusy.value) return
  const request = ++templateRequest
  templateBusy.value = true
  templateError.value = ''
  try {
    const saved = await namedTemplatesApi.save(null, name, items.value)
    if (request === templateRequest) {
      closeTemplatePanel()
      notice.value = 'Template saved: ' + saved.name
    }
  } catch (err) {
    if (request === templateRequest) templateError.value = detail(err, "Couldn't save the template.")
  } finally {
    if (request === templateRequest) templateBusy.value = false
  }
}
const axios = inject<AxiosInstance>('axios')!
const plan = ref<Plan | null>(null)
type EditorItem = PlanItem & { editorId: number }
let nextEditorId = 0
const items = ref<EditorItem[]>([])
const showSongValidation = ref(false)
const incompleteSongs = computed(() => missingSongNumbers(items.value))
const missingSongsMessage = computed(() => {
  const numbers = incompleteSongs.value
  return numbers.length === 1
    ? `Song row ${numbers[0]} needs a title or a song from the library.`
    : `Song rows ${numbers.join(', ')} need a title or a song from the library.`
})

function validateSongs() {
  if (!incompleteSongs.value.length) return true
  showSongValidation.value = true
  openId.value = items.value.find(songNeedsTitle)?.editorId ?? null
  const id = openId.value
  void nextTick(() => {
    const input = document.getElementById('song-title-' + id)
    input?.scrollIntoView({ block: 'center' })
    input?.focus({ preventScroll: true })
  })
  return false
}
const canCreateFromTemplate = computed(() => !isTemplate.value && !items.value.length && !plan.value?.items.length)
const openId = ref<number | null>(null)
const draggedId = ref<number | null>(null)
const loading = ref(true)
const loadFailed = ref(false)
const lookupError = ref('')
let loadSequence = 0
const status = ref<'draft' | 'final'>('draft')
const error = ref('')
const notice = ref('')
const saving = ref(false)
const songQuery = ref<Record<number, string>>({})
type SongOption = { id: number; name: string; secondaryName?: string | null; code?: string | null; songKey?: string | null }
type SongUsage = { songId: number; lastUsed: string | null; timesUsedLast3Months: number }
const songResults = ref<Record<number, SongOption[]>>({})
const usageBefore = computed(() => plan.value?.occurrence.date ?? null)
const usageBySong = ref<Record<string, SongUsage>>({})
const unavailableUsage = ref<Record<string, boolean>>({})
const fetchingUsage = new Set<string>()
const usageKey = (before: string | null, songId: number) => `${before ?? 'today'}:${songId}`
const visibleSongIds = computed(() => Array.from(new Set([
  ...items.value.filter(item => item.itemType === 'song' && item.songId).map(item => item.songId!),
  ...Object.values(songResults.value).flat().map(song => song.id),
])))

watch([usageBefore, visibleSongIds], async ([before, ids]) => {
  const key = (songId: number) => usageKey(before, songId)
  const missing = ids.filter(id => !usageBySong.value[key(id)] && !fetchingUsage.has(key(id)))
  missing.forEach(id => fetchingUsage.add(key(id)))
  for (let offset = 0; offset < missing.length; offset += 100) {
    const batch = missing.slice(offset, offset + 100)
    const params = new URLSearchParams()
    if (before) params.set('before', before)
    batch.forEach(id => params.append('song_ids', String(id)))
    try {
      const response = await axios.get<SongUsage[]>('/songs/usage-summaries', { params })
      for (const usage of response.data) usageBySong.value[key(usage.songId)] = usage
      batch.forEach(id => { unavailableUsage.value[key(id)] = !usageBySong.value[key(id)] })
    } catch {
      batch.forEach(id => { unavailableUsage.value[key(id)] = true })
    } finally {
      batch.forEach(id => fetchingUsage.delete(key(id)))
    }
  }
})

function songUsageLabel(songId: number) {
  const key = usageKey(usageBefore.value, songId)
  const usage = usageBySong.value[key]
  if (!usage) return unavailableUsage.value[key] ? 'Song history unavailable' : 'Loading song history…'
  const last = usage.lastUsed ? `Last planned: ${dayjs(usage.lastUsed).format('D MMM YYYY')}` : 'No past service plans'
  return `${last} · In ${usage.timesUsedLast3Months} ${usage.timesUsedLast3Months === 1 ? 'service' : 'services'} in the last 3 months`
}

const personQuery = ref<Record<number, string>>({})
const personResults = ref<Record<number, { id: number; firstName?: string; lastName?: string; preferredName?: string; profileImage?: { id?: number | string | null } | null; externalImageUrl?: string | null }[]>>({})

const seriesId = computed(() => String(route.params.seriesId))
const date = computed(() => String(route.params.date || ''))

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadFailed.value = false
  error.value = ''
  lookupError.value = ''
  notice.value = ''
  openId.value = null
  showSongValidation.value = false
  closeTemplatePanel()
  templateName.value = ''
  appliedNamedTemplate.value = ''
  plan.value = null
  serviceLeader.value = null
  savedDraftSnapshot.value = ''
  autosaveError.value = ''
  autosaveConfirmed.value = false
  items.value = []
  try {
    if (props.namedTemplate) {
      if (!namedTemplateId.value) return
      const saved = await namedTemplatesApi.get(namedTemplateId.value)
      if (request !== loadSequence) return
      templateName.value = saved.name
      items.value = saved.items.map(blankItem)
      return
    }
    if (props.template) {
      const templateItems = await eventsApi.template(seriesId.value)
      if (request === loadSequence) items.value = templateItems.map(blankItem)
      return
    }
    const loadedPlan = await eventsApi.plan(seriesId.value, date.value)
    if (request !== loadSequence) return
    plan.value = loadedPlan
    serviceLeader.value = loadedPlan.serviceLeader ?? null
    status.value = loadedPlan.status
    items.value = loadedPlan.items.map(blankItem)
    savedDraftSnapshot.value = draftSnapshot.value
  } catch {
    if (request !== loadSequence) return
    loadFailed.value = true
    error.value = "Couldn't load the order of service."
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

const draftSnapshot = computed(() => JSON.stringify(items.value.map(itemPayload)))
const savedDraftSnapshot = ref('')
const hasUnsavedPlan = computed(() => !isTemplate.value && !!plan.value && draftSnapshot.value !== savedDraftSnapshot.value)
const autosaveError = ref('')
const autosaving = ref(false)
const autosaveConfirmed = ref(false)
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
let draftWrite: Promise<boolean> | null = null

function clearAutosaveTimer() {
  clearTimeout(autosaveTimer)
  autosaveTimer = undefined
}

function scheduleAutosave() {
  clearAutosaveTimer()
  if (!hasUnsavedPlan.value || status.value !== 'draft' || loading.value || saving.value || draftWrite) return
  autosaveTimer = setTimeout(() => { void saveDraftInBackground() }, 700)
}

function saveDraftInBackground(): Promise<boolean> {
  clearAutosaveTimer()
  if (draftWrite) return draftWrite
  if (!hasUnsavedPlan.value || status.value !== 'draft' || loading.value || saving.value) return Promise.resolve(true)
  const context = loadSequence
  const snapshot = draftSnapshot.value
  const editedItems = items.value.map(item => ({ ...item }))
  const series = seriesId.value
  const originalDate = date.value
  autosaving.value = true
  autosaveError.value = ''
  const write = async () => {
    let savedSuccessfully = false
    try {
      const saved = await eventsApi.savePlan(series, originalDate, 'draft', editedItems)
      if (context === loadSequence) {
        plan.value = saved
        savedDraftSnapshot.value = snapshot
        autosaveConfirmed.value = true
      }
      savedSuccessfully = true
      return true
    } catch (err) {
      if (context === loadSequence) autosaveError.value = detail(err, "Couldn't autosave. Your changes are still here.")
      return false
    } finally {
      draftWrite = null
      autosaving.value = false
      if (savedSuccessfully || snapshot !== draftSnapshot.value) scheduleAutosave()
    }
  }
  draftWrite = write()
  return draftWrite
}

async function flushDraft(): Promise<boolean> {
  while (draftWrite || (hasUnsavedPlan.value && status.value === 'draft')) {
    if (saving.value || !(await saveDraftInBackground())) return false
  }
  return true
}

async function protectNavigation() {
  if (isTemplate.value) return true
  if (saving.value) return false
  if (status.value === 'final' && hasUnsavedPlan.value) {
    return window.confirm('This final plan has unsaved edits. Leave without saving them?')
  }
  return flushDraft()
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!hasUnsavedPlan.value && !draftWrite && (isTemplate.value || !saving.value)) return
  event.preventDefault()
  event.returnValue = ''
}

watch(draftSnapshot, scheduleAutosave)
watch(() => route.fullPath, load, { immediate: true })
onBeforeRouteLeave(protectNavigation)
onBeforeRouteUpdate(protectNavigation)
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onUnmounted(() => {
  clearAutosaveTimer()
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

const total = computed(() => items.value.reduce((sum, item) => sum + (Number(item.durationMinutes) || 0), 0))

const addItem = (type: PlanItemType) => {
  if (templatePanel.value === 'pick') closeTemplatePanel()
  const preset = PLAN_ITEM_TYPES.find((entry) => entry.value === type)
  const editorId = ++nextEditorId
  items.value.push({
    editorId,
    itemType: type,
    title: '',
    durationMinutes: preset?.defaultMinutes ?? 5,
    personName: '',
    songKey: '',
    scriptureReference: '',
    notes: '',
  })
  openId.value = editorId
  addMenuOpen.value = false
}

const addMenuOpen = ref(false)
const quickItems: { value: PlanItemType; label: string }[] = [
  { value: 'song', label: 'Song' },
  { value: 'reading', label: 'Reading' },
  { value: 'prayer', label: 'Prayer' },
]
const moreItems = PLAN_ITEM_TYPES.filter(type => !quickItems.some(item => item.value === type.value))
const move = (index: number, direction: number) => reorder(index, index + direction)

const reorder = (index: number, target: number) => {
  if (index < 0 || index === target || saving.value) return
  if (target < 0 || target >= items.value.length) return
  const next = [...items.value]
  const [row] = next.splice(index, 1)
  next.splice(target, 0, row)
  items.value = next
}

const dropOn = (index: number) => {
  const source = items.value.findIndex(item => item.editorId === draggedId.value)
  draggedId.value = null
  reorder(source, index)
}

const save = async (nextStatus: 'draft' | 'final' = status.value) => {
  if (saving.value || loading.value || loadFailed.value) return
  if (!isTemplate.value && nextStatus === 'final' && !validateSongs()) return
  const request = loadSequence
  clearAutosaveTimer()
  saving.value = true
  error.value = ''
  autosaveError.value = ''
  try {
    if (props.namedTemplate) {
      if (!templateName.value.trim()) {
        error.value = 'Enter a template name.'
        return
      }
      const wasNew = !namedTemplateId.value
      const saved = await namedTemplatesApi.save(namedTemplateId.value, templateName.value.trim(), items.value)
      if (request !== loadSequence) return
      if (wasNew) {
        await router.replace({ name: 'named-service-template', params: { templateId: saved.id } })
        notice.value = 'Template created.'
        return
      }
      templateName.value = saved.name
      items.value = saved.items.map(blankItem)
      notice.value = 'Template saved.'
    } else if (props.template) {
      const saved = await eventsApi.saveTemplate(seriesId.value, items.value)
      if (request !== loadSequence) return
      items.value = saved.map(blankItem)
      notice.value = 'Template saved. New plans start from this.'
    } else {
      if (draftWrite) await draftWrite
      const saved = await eventsApi.savePlan(seriesId.value, date.value, nextStatus, items.value)
      if (request !== loadSequence) return
      plan.value = saved
      appliedNamedTemplate.value = ''
      status.value = saved.status
      items.value = saved.items.map(blankItem)
      savedDraftSnapshot.value = draftSnapshot.value
      notice.value = saved.status === 'final' ? 'Plan marked final.' : 'Draft saved.'
    }
    openId.value = null
    showSongValidation.value = false
  } catch (err) {
    if (request === loadSequence) error.value = detail(err)
  } finally {
    saving.value = false
  }
}

const searchSongs = async (index: number) => {
  lookupError.value = ''
  const term = songQuery.value[index] || ''
  songResults.value[index] = []
  if (term.trim().length < 2) {
    return
  }
  try {
    const response = await axios.get('/songs', { params: { search: term, page: 1, page_size: 8 } })
    if (songQuery.value[index] === term && items.value.some(item => item.editorId === index)) songResults.value[index] = response.data.items ?? []
  } catch {
    if (songQuery.value[index] === term) lookupError.value = 'Could not search the song library. Please try again.'
  }
}

const chooseSong = (index: number, song: SongOption) => {
  const item = items.value[index]
  item.songId = song.id
  item.songName = song.name
  item.title = song.name
  if (!item.songKey) item.songKey = song.songKey || ''
  songResults.value[item.editorId] = []
  songQuery.value[item.editorId] = ''
}

const searchPeople = async (index: number) => {
  lookupError.value = ''
  const term = personQuery.value[index] || ''
  personResults.value[index] = []
  if (term.trim().length < 2) {
    return
  }
  try {
    const response = await axios.get('/people', { params: { full_name: term, page: 1, page_size: 8 } })
    if (personQuery.value[index] === term && items.value.some(item => item.editorId === index)) personResults.value[index] = response.data.items ?? []
  } catch {
    if (personQuery.value[index] === term) lookupError.value = 'Could not search the people directory. Please try again.'
  }
}

const choosePerson = (index: number, person: { id: number; firstName?: string; lastName?: string; preferredName?: string }) => {
  const item = items.value[index]
  item.personId = person.id
  item.personName = ''
  item.personDisplayName = [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ')
  personResults.value[item.editorId] = []
  personQuery.value[item.editorId] = ''
}

const clearPerson = (index: number) => {
  items.value[index].personId = null
  items.value[index].personDisplayName = ''
}

function blankItem(item: PlanItem): EditorItem {
  return { ...item, editorId: ++nextEditorId, title: item.title ?? '', personName: item.personName ?? '', songKey: item.songKey ?? '', notes: item.notes ?? '' }
}

function detail(err: unknown, fallback = "Couldn't save the order of service.") {
  const message = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
  if (typeof message === 'string') return message
  // FastAPI returns a list when specific request fields are invalid.
  if (Array.isArray(message)) {
    const first = message[0] as { loc?: unknown[]; msg?: unknown } | undefined
    const itemsAt = first?.loc?.indexOf('items') ?? -1
    const index = itemsAt >= 0 ? first?.loc?.[itemsAt + 1] : undefined
    if (typeof first?.msg === 'string') {
      const text = first.msg.replace(/^Value error, /, '')
      return typeof index === 'number' ? `Row ${index + 1}: ${text}` : text
    }
  }
  return fallback
}

const heading = computed(() => {
  if (props.namedTemplate) return namedTemplateId.value ? 'Edit service template' : 'Create service template'
  if (props.template) return 'Order of service template'
  if (!plan.value) return 'Order of service'
  return plan.value.occurrence.title
})

async function loadBookletEntries() {
  if (status.value === 'draft' && !(await flushDraft())) throw new Error('Save the draft before downloading its booklets.')
  return bookletEntries((await eventsApi.plan(seriesId.value, date.value)).items)
}

const plannedStart = (index: number) => {
  const start = plan.value?.occurrence.startTime
  if (!start) return ''
  const [hours, minutes] = start.split(':').map(Number)
  const elapsed = items.value.slice(0, index).reduce((sum, item) => sum + (Number(item.durationMinutes) || 0), 0)
  const totalMinutes = hours * 60 + minutes + elapsed
  return formatTime(`${String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`)
}

const printPlan = () => window.print()
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <Toaster :message="notice" type="success" :show="Boolean(notice)" :timeout="2500" @close="notice = ''" />

  <div class="app-page print-hidden">
    <div class="app-page-header">
      <router-link class="inline-flex text-gray-600 no-underline" :to="namedTemplate ? { name: 'named-service-templates' } : template ? { name: 'events' } : { name: 'services' }" aria-label="Back">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <div class="grow min-w-0">
        <h1>{{ heading }}</h1>
        <p v-if="plan" class="mt-1 text-sm text-gray-500">
          {{ dayjs(plan.occurrence.date).format('dddd D MMMM YYYY') }} · {{ timeRange(plan.occurrence) }}
          <template v-if="appliedNamedTemplate"> · loaded from {{ appliedNamedTemplate }}</template>
        </p>
      </div>
      <button type="button" class="app-link-btn" @click="printPlan">Print</button>
    </div>

    <div class="app-page-section mx-auto max-w-6xl space-y-4 pb-10">
      <label v-if="namedTemplate && !loading && !loadFailed" class="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-700">
        Template name
        <input v-model="templateName" :disabled="saving" maxlength="120" class="app-field mt-2 max-w-lg" placeholder="e.g. Communion service" />
      </label>
      <LoadingIndicator v-if="loading" label="Loading the order of service…" />
      <p v-else-if="loadFailed" class="app-empty-state"><button type="button" class="app-link-btn" @click="load">Try loading again</button></p>
      <ServiceLeaderPicker v-if="!loading && !loadFailed && plan && !isTemplate"
        :key="seriesId + ':' + date" :series-id="seriesId" :date="date" :assigned="serviceLeader"
        :cancelled="plan.occurrence.status === 'cancelled'" @assigned="serviceLeader = $event" />
      <SongBookletDownloads v-if="!loading && !loadFailed && plan && !isTemplate && plan.occurrence.status !== 'cancelled'"
        :key="seriesId + ':' + date" :title="plan.occurrence.title + ' ' + plan.occurrence.date"
        :load-entries="loadBookletEntries" :disabled="saving || (status === 'final' && hasUnsavedPlan)" />
      <fieldset v-if="!loading && !loadFailed" :disabled="saving" class="min-w-0 space-y-4">
      <legend class="sr-only">Order of service editor</legend>
      <section class="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-indigo-700">{{ namedTemplate ? 'Reusable template' : template ? 'Recurring template' : 'This service only' }}</p>
            <h2 class="mt-1 text-xl font-semibold text-slate-900">Running order</h2>
            <p class="mt-1 text-sm text-slate-500">{{ items.length }} {{ items.length === 1 ? 'item' : 'items' }} · {{ total }} minutes planned</p>
          </div>
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Add plan items">
            <button v-for="type in quickItems" :key="type.value" type="button" class="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100" @click="addItem(type.value)">+ {{ type.label }}</button>
            <div class="relative" @keydown.esc="addMenuOpen = false">
              <button type="button" class="app-link-btn" :aria-expanded="addMenuOpen" aria-controls="more-plan-items" @click="addMenuOpen = !addMenuOpen">+ More</button>
              <div v-show="addMenuOpen" id="more-plan-items" class="absolute right-0 z-20 mt-2 grid w-48 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                <button v-for="type in moreItems" :key="type.value" type="button" class="rounded-md px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-indigo-50" @click="addItem(type.value)">{{ type.label }}</button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div v-if="items.length === 0" class="app-empty-state">
        <div class="max-w-md text-center">
          <p class="text-base font-semibold text-slate-800">{{ isTemplate ? 'Build your template' : 'This plan is empty' }}</p>
          <p class="mt-1 text-sm">Add songs, readings, a sermon and the other parts of the service.</p>
          <button v-if="canCreateFromTemplate && templatePanel !== 'pick'" type="button" class="mt-4 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800" @click="showTemplates">Create from template</button>
        </div>
      </div>
      <div v-else-if="!isTemplate" class="flex flex-wrap justify-end gap-2">
        <button type="button" class="app-link-btn" @click="closeTemplatePanel(); nameForCopy = ''; templatePanel = 'save'">Save as template</button>
      </div>
      <section v-if="templatePanel" class="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="template-panel-title">
        <div class="flex items-center justify-between gap-2">
          <h3 id="template-panel-title" class="text-lg font-semibold text-slate-900">{{ templatePanel === 'pick' ? 'Create from template' : 'Save as template' }}</h3>
          <button type="button" class="app-link-btn" @click="closeTemplatePanel">Close</button>
        </div>
        <p v-if="templateError" class="mt-3 text-sm text-red-700" role="alert">{{ templateError }}</p>
        <LoadingIndicator v-if="templateBusy && templatePanel === 'pick'" label="Loading templates…" />
        <template v-if="templatePanel === 'pick'">
          <div v-if="templateChoices.length" class="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_2fr]">
            <div class="grid content-start gap-2">
              <button v-for="choice in templateChoices" :key="choice.id" type="button" :aria-pressed="choice.id === selectedTemplate?.id" class="rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-indigo-50" :class="{ 'bg-indigo-50 border-indigo-300': choice.id === selectedTemplate?.id }" @click="loadTemplateChoice(choice.id)">
                <span class="block text-sm font-medium text-slate-900">{{ choice.name }}</span>
                <span class="text-xs text-slate-500">{{ choice.itemCount }} {{ choice.itemCount === 1 ? 'item' : 'items' }}</span>
              </button>
            </div>
            <div class="rounded-lg bg-slate-50 p-4">
              <template v-if="selectedTemplate">
                <p class="font-semibold">{{ selectedTemplate.name }}</p>
                <ol v-if="selectedTemplate.items.length" class="mt-2 divide-y divide-slate-200">
                  <li v-for="(item, i) in selectedTemplate.items" :key="i" class="flex justify-between gap-3 py-1.5 text-sm">
                    <span>{{ item.title || item.songName || (songNeedsTitle(item) ? 'Song to be chosen' : planItemLabel(item.itemType)) }}</span><span class="shrink-0 text-slate-500">{{ item.durationMinutes || 0 }} min</span>
                  </li>
                </ol>
                <p v-else class="mt-2 text-sm text-slate-500">This template is empty. Add items to it before using it.</p>
                <Button class="mt-3" :disabled="!selectedTemplate.items.length" @click="applyTemplate">Use this template</Button>
              </template>
              <p v-else class="text-sm text-slate-500">Choose a template to preview its running order.</p>
            </div>
          </div>
          <div v-else-if="!templateBusy && !templateError" class="mt-3 space-y-2">
            <p class="text-sm text-slate-600">No templates available.</p>
            <router-link class="app-link-btn" :to="{ name: 'new-service-template' }">Create template</router-link>
          </div>
          <button v-if="templateError && !templateChoices.length" type="button" class="app-link-btn mt-3" @click="loadTemplateChoice()">Try again</button>
        </template>
        <div v-else class="mt-3 flex flex-wrap items-end gap-2">
          <label class="min-w-48 grow text-sm text-slate-700">
            Template name
            <input v-model="nameForCopy" :disabled="templateBusy" maxlength="120" class="app-field mt-1" placeholder="e.g. Christmas service" @keydown.enter.prevent="saveCopyAsTemplate" />
          </label>
          <Button :disabled="!nameForCopy.trim() || templateBusy" :show-loader="templateBusy" @click="saveCopyAsTemplate">Create template</Button>
        </div>
      </section>
      <p v-if="showSongValidation && incompleteSongs.length" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{{ missingSongsMessage }}</p>
      <p v-if="lookupError" role="alert" class="text-sm text-red-700">{{ lookupError }}</p>
      <div v-if="items.length" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <article v-for="(item, index) in items" :key="item.editorId" class="group" @dragover.prevent @drop.prevent="dropOn(index)">
          <div class="flex min-h-16 items-stretch gap-1 border-l-4 border-transparent px-2 py-1 sm:gap-2 sm:px-4" :class="openId === item.editorId ? 'border-l-indigo-600 bg-indigo-50/60' : 'hover:bg-slate-50'">
            <span class="hidden cursor-grab select-none items-center px-1 text-slate-400 sm:flex" draggable="true" aria-hidden="true" title="Drag to reorder" @dragstart="draggedId = item.editorId; $event.dataTransfer?.setData('text/plain', String(item.editorId))" @dragend="draggedId = null">⠿</span>
            <button type="button" class="grid min-w-0 flex-1 grid-cols-[3.7rem_minmax(0,1fr)_2.6rem] items-center gap-2 text-left sm:grid-cols-[5rem_minmax(0,1fr)_minmax(7rem,0.7fr)_3.2rem] sm:gap-4" :aria-expanded="openId === item.editorId" :aria-controls="'plan-fields-' + item.editorId" @click="openId = openId === item.editorId ? null : item.editorId">
              <span class="text-xs font-medium tabular-nums text-slate-600 sm:text-sm">{{ plannedStart(index) || String(index + 1).padStart(2, '0') }}</span>
              <span class="min-w-0 py-1">
                <span class="block truncate text-sm font-semibold text-slate-900">{{ item.title || item.songName || (songNeedsTitle(item) ? 'Song to be chosen' : planItemLabel(item.itemType)) }}</span>
                <span v-if="item.itemType === 'song' && item.songId" class="block text-xs text-slate-600">{{ songUsageLabel(item.songId) }}</span>
                <span v-if="showSongValidation && songNeedsTitle(item)" class="block text-xs font-medium text-red-700">Needs a song or title</span>
                <span class="block truncate text-xs text-slate-500">{{ planItemLabel(item.itemType) }}<template v-if="item.songKey"> · {{ item.songKey }}</template><template v-if="item.scriptureReference"> · {{ item.scriptureReference }}</template></span>
                <span v-if="item.personDisplayName || item.personName" class="block truncate text-xs text-slate-500 sm:hidden">{{ item.personDisplayName || item.personName }}</span>
              </span>
              <span class="hidden truncate text-sm text-slate-600 sm:block">{{ item.personDisplayName || item.personName || '—' }}</span>
              <span class="text-right text-xs tabular-nums text-slate-500">{{ item.durationMinutes || 0 }} min</span>
            </button>
            <div class="flex shrink-0 items-center gap-0.5 pl-1">
              <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="index === 0" :aria-label="'Move item ' + (index + 1) + ' up'" @click="move(index, -1)">↑</button>
              <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="index === items.length - 1" :aria-label="'Move item ' + (index + 1) + ' down'" @click="move(index, 1)">↓</button>
            </div>
          </div>
          <div v-show="openId === item.editorId" :id="'plan-fields-' + item.editorId" class="space-y-3 border-t border-indigo-100 bg-indigo-50/40 px-4 py-4 sm:px-8">
        <div v-if="item.itemType === 'song'" class="space-y-2">
          <p v-if="item.songId" class="text-sm text-gray-800">
            {{ item.songName || item.title }}
            <span class="block text-xs text-slate-600">{{ songUsageLabel(item.songId) }}</span>
            <button type="button" class="ml-2 text-sky-700" @click="item.songId = null; item.songName = null; item.title = ''">Change</button>
          </p>
          <label v-else class="block text-sm text-slate-700">
            Find a song in the library
            <input v-model="songQuery[item.editorId]" class="app-field mt-1" placeholder="Search the song library" @input="searchSongs(item.editorId)" />
          </label>
          <ul v-if="songResults[item.editorId]?.length" class="rounded-md border border-gray-200">
            <li v-for="song in songResults[item.editorId]" :key="song.id">
              <button type="button" class="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50" @click="chooseSong(index, song)">
                <span v-if="song.code" class="mr-1 text-slate-600">{{ song.code }} ·</span>{{ songTitle(song) }}<span v-if="song.songKey" class="text-slate-600"> · {{ song.songKey }}</span>
                <span class="block text-xs text-slate-600">{{ songUsageLabel(song.id) }}</span>
              </button>
            </li>
          </ul>
          <div v-if="!item.songId">
            <label :for="'song-title-' + item.editorId" class="block text-sm text-slate-700">Or enter a song title</label>
            <input :id="'song-title-' + item.editorId" v-model="item.title" class="app-field mt-1" placeholder="e.g. Opening hymn"
              :aria-invalid="showSongValidation && songNeedsTitle(item)" :aria-describedby="'song-title-help-' + item.editorId" />
            <p :id="'song-title-help-' + item.editorId" class="mt-1 text-xs" :class="showSongValidation && songNeedsTitle(item) ? 'text-red-700' : 'text-slate-500'">
              Leave this blank in a template or draft. Add a song or title before marking the service plan final.
            </p>
          </div>
          <input v-model="item.songKey" class="app-field" placeholder="Key for this service" />
        </div>

        <input v-else v-model="item.title" class="app-field" :placeholder="item.itemType === 'sermon' ? 'Sermon title' : 'Title'" />
        <input v-if="item.itemType === 'reading' || item.itemType === 'sermon'" v-model="item.scriptureReference" class="app-field" placeholder="Passage, such as John 1:1-14" />

        <div class="space-y-2">
          <p v-if="item.personId" class="text-sm text-gray-800">
            {{ item.personDisplayName }}
            <button type="button" class="ml-2 text-sky-700" @click="clearPerson(index)">Change</button>
          </p>
          <template v-else>
            <input v-model="personQuery[item.editorId]" class="app-field" placeholder="Search people, or type a guest name below" @input="searchPeople(item.editorId)" />
            <ul v-if="personResults[item.editorId]?.length" class="rounded-md border border-gray-200">
              <li v-for="person in personResults[item.editorId]" :key="person.id">
                <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50" @click="choosePerson(index, person)">
                  <PersonAvatar :person="person" />
                  <span>{{ person.preferredName || person.firstName }} {{ person.lastName }}</span>
                </button>
              </li>
            </ul>
            <input v-model="item.personName" class="app-field" placeholder="Guest name" />
          </template>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-sm text-gray-700">
            Minutes
            <input v-model.number="item.durationMinutes" class="app-field mt-1" type="number" min="0" max="600" />
          </label>
          <label class="text-sm text-gray-700">
            Notes
            <textarea v-model="item.notes" class="app-field mt-1" rows="2" />
          </label>
        </div>
          <div class="flex items-center justify-between gap-3 pt-1">
            <button type="button" class="app-danger-btn" @click="items.splice(index, 1); openId = null">Remove item</button>
            <button type="button" class="app-link-btn" @click="openId = null">Done editing</button>
          </div>
          </div>
        </article>
      </div>
      <div class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-md">
        <p class="mr-auto text-sm font-medium text-slate-600">{{ namedTemplate ? 'Template library' : template ? 'Series template' : status === 'final' ? 'Final plan' : 'Draft plan' }}</p>
        <Button v-if="isTemplate" :show-loader="saving" @click="save()">Save template</Button>
        <template v-else>
          <span v-if="status === 'draft'" role="status" class="text-sm" :class="autosaveError ? 'text-red-700' : 'text-slate-600'">
            {{ autosaveError || (autosaving ? 'Saving draft…' : hasUnsavedPlan ? 'Unsaved changes' : autosaveConfirmed ? 'Draft saved' : 'Changes autosave') }}
          </span>
          <button v-if="status === 'draft' && autosaveError && hasUnsavedPlan" type="button" class="app-link-btn" @click="saveDraftInBackground">Retry save</button>
          <button v-if="status === 'final'" type="button" class="app-link-btn" @click="save('draft')">Save as draft</button>
          <Button :show-loader="saving" @click="save('final')">{{ status === 'final' ? 'Save final plan' : 'Mark final' }}</Button>
        </template>
      </div>
      </fieldset>
    </div>
  </div>

  <article v-if="plan || isTemplate" class="mx-auto hidden max-w-3xl px-8 py-6 print:block">
    <p class="text-sm uppercase tracking-wide text-gray-500">{{ isTemplate ? 'Template' : 'Run sheet' }}</p>
    <h1 class="mt-1">{{ heading }}</h1>
    <p v-if="plan" class="mt-1 text-sm text-gray-600">{{ dayjs(plan.occurrence.date).format('dddd D MMMM YYYY') }} · {{ timeRange(plan.occurrence) }}</p>
    <p v-if="serviceLeader && !isTemplate" class="mt-2 text-sm">Service leader: {{ serviceLeader.name }}</p>
    <table class="mt-6 w-full text-sm">
      <tbody>
        <tr v-for="(item, index) in items" :key="index" class="border-b border-gray-200">
          <td class="w-16 py-2 align-top text-gray-500">{{ plannedStart(index) }}</td>
          <td class="py-2 align-top">
            <p class="font-medium">{{ item.songName || item.title || (songNeedsTitle(item) ? 'Song to be chosen' : planItemLabel(item.itemType)) }}</p>
            <p class="text-gray-600">
              {{ planItemLabel(item.itemType) }}
              <template v-if="item.songKey"> · {{ item.songKey }}</template>
              <template v-if="item.scriptureReference"> · {{ item.scriptureReference }}</template>
              <template v-if="item.personDisplayName || item.personName"> · {{ item.personDisplayName || item.personName }}</template>
            </p>
            <p v-if="item.notes" class="text-gray-500">{{ item.notes }}</p>
          </td>
          <td class="w-16 py-2 text-right align-top text-gray-500">{{ item.durationMinutes || 0 }}m</td>
        </tr>
      </tbody>
    </table>
  </article>
</template>
