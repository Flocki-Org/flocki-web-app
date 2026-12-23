<script setup lang="ts">
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/vue'
import WatchOccurrence from '@/components/notifications/WatchOccurrence.vue'
import { hasAnyScope, hasPermission } from '@/accessSession'
import { songTitle } from '@/utils/songTitle'
import ServiceSongLabels from '@/components/worship/ServiceSongLabels.vue'
import PlannerSongReasons from '@/components/worship/PlannerSongReasons.vue'
import ServiceSuggestionReasons, { type ServiceSongMatch } from '@/components/worship/ServiceSuggestionReasons.vue'
import ServiceHandover from '@/components/events/ServiceHandover.vue'
import ServicePlanReadiness from '@/components/events/ServicePlanReadiness.vue'
import ServiceWorshipTeam from '@/components/events/ServiceWorshipTeam.vue'
import { serviceWorshipTeam } from '@/utils/serviceWorshipTeam'
import ServiceSundayView from '@/components/events/ServiceSundayView.vue'
import ServiceItemIcon from '@/components/events/ServiceItemIcon.vue'
import ServicePlanPrint from './ServicePlanPrint.vue'
import RemoveServiceItemDialog from '@/components/events/RemoveServiceItemDialog.vue'
import SongBookletDownloads from '@/components/worship/SongBookletDownloads.vue'
import ServiceLeaderPicker from '@/components/ServiceLeaderPicker.vue'
import ServiceRosterCoverage from '@/components/events/ServiceRosterCoverage.vue'
import { type RosterPerson } from '@/api/ministryRosters'
import { rostersApi, type DutyOption } from '@/api/rosters'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { eventsApi, planItemPayload, namedTemplatesApi, currentAssignmentResponse, type NamedTemplate, type NamedTemplateSummary, type Plan, type PlanItem, type PlanItemType } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { PLAN_ITEM_TYPES, formatTime, planItemLabel, timeRange } from '@/utils/events'

import { blockEnd, durationBefore, movePlanBlock, removePlanRow, scheduledMinutes, sectionRangeEnd, sectionStarts, timingLabel } from '@/utils/servicePlanLayout'

import { missingSongNumbers, songNeedsTitle } from './planSongValidation'

const props = defineProps<{ template?: boolean; namedTemplate?: boolean }>()
const route = useRoute()
const router = useRouter()
const namedTemplateId = computed(() => route.params.templateId ? String(route.params.templateId) : null)
const isTemplate = computed(() => props.template || props.namedTemplate)
const templateName = ref('')
const serviceLeader = ref<RosterPerson | null>(null)
const groupOptions = ref<{ id: number; name: string }[]>([])
const groupState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const worshipTeamGroupId = ref<number | null>(null)
const effectiveWorshipTeam = computed(() => serviceWorshipTeam(plan.value, worshipTeamGroupId.value))
const effectiveWorshipTeamId = computed(() => effectiveWorshipTeam.value?.id ?? null)
const worshipTeamName = computed(() => effectiveWorshipTeam.value?.name ?? '')
function effectiveGroupName(item: PlanItem) {
  return item.assignedGroupName || (!isTemplate.value && item.itemType === 'song' && !item.skipWorshipTeamDefault ? worshipTeamName.value : null)
}
function assignmentSelection(item: PlanItem) {
  return item.assignedGroupId ?? (item.skipWorshipTeamDefault && item.itemType === 'song' ? 'none' : '')
}
async function loadAssignmentGroups() {
  if (groupState.value === 'loading' || groupState.value === 'ready') return
  groupState.value = 'loading'
  const context = route.fullPath
  try {
    const { data } = await axios.get(pickerPath.value + '/groups', { params: templatePickerParams.value })
    if (context !== route.fullPath) return
    groupOptions.value = data.items
    groupState.value = 'ready'
  } catch {
    if (context === route.fullPath) groupState.value = 'error'
  }
}
function setAssignmentGroup(item: PlanItem, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const group = groupOptions.value.find(option => String(option.id) === value)
  if (value === String(item.assignedGroupId)) return
  item.skipWorshipTeamDefault = item.itemType === 'song' && value === 'none'
  item.assignedGroupId = group?.id ?? null
  item.assignedGroupName = group?.name ?? null
}
function assignmentName(item: PlanItem, includeDefault = true) {
  return [includeDefault ? effectiveGroupName(item) : item.assignedGroupName, item.personDisplayName || item.personName].filter(Boolean).join(' · ')
}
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
      const { data: selected } = await axios.get<NamedTemplate>(planningPath.value + '/templates/' + id)
      if (request === templateRequest) selectedTemplate.value = selected
    } else {
      const { data: choices } = await axios.get<NamedTemplateSummary[]>(planningPath.value + '/templates')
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
function updateLeader(latest: Plan) {
  // Keep unsaved edits to the order of service in place.
  if (plan.value?.occurrence.key !== latest.occurrence.key) return
  plan.value = latest
  serviceLeader.value = latest.serviceLeader ?? null
}
const rosterManaged = (key: string) => !isTemplate.value && Boolean(plan.value?.rosterCoverage?.some(entry => entry.ministryKey === key))
const rosterOwnedItem = (item: PlanItem) => (item.itemType === 'song' && rosterManaged('worship')) ||
  (item.itemType === 'sermon' && rosterManaged('preaching')) ||
  (item.itemType === 'corporate_reading' && rosterManaged('corporate-bible-reading'))
const fullEditor = computed(() => isTemplate.value
  ? hasPermission(namedTemplateId.value || !props.namedTemplate ? 'service_templates.edit' : 'service_templates.create')
  : plan.value?.canEdit === true)
const musicEditor = computed(() => !isTemplate.value && !fullEditor.value && plan.value?.canEditSongs === true)
const canEditPlan = computed(() => fullEditor.value || musicEditor.value)
const canAddSongs = computed(() => fullEditor.value || (musicEditor.value && (
  !plan.value?.editableSongGroupIds?.length || (effectiveWorshipTeamId.value != null && plan.value.editableSongGroupIds.includes(effectiveWorshipTeamId.value))
)))
const canDownloadBooklets = computed(() => hasAnyScope('service_booklets.view'))
function canEditRow(item: PlanItem) {
  if (fullEditor.value) return true
  if (!musicEditor.value || item.itemType !== 'song') return false
  const groups = plan.value?.editableSongGroupIds
  const group = item.assignedGroupId ?? (!item.skipWorshipTeamDefault ? effectiveWorshipTeamId.value : null)
  return !groups?.length || (group != null && groups.includes(group))
}
type EditorItem = PlanItem & { editorId: number }
let nextEditorId = 0
const sectionAnchor = ref<number | null>(null)
const sectionRange = ref<number[]>([])
const sectionTarget = ref<string | null>(null)
const sectionTitle = ref('')
const sectionDialog = ref<HTMLDialogElement | null>(null)
const removeDialog = ref<InstanceType<typeof RemoveServiceItemDialog> | null>(null)
const removeTargetId = ref<number | null>(null)
const items = ref<EditorItem[]>([])
const removeTarget = computed(() => items.value.find(item => item.editorId === removeTargetId.value))
const concurrentSongs = computed(() => {
  const key = removeTarget.value?.timingKey
  return key ? items.value.filter(item => item.duringItemKey === key).length : 0
})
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
const canCreateFromTemplate = computed(() => !isTemplate.value && fullEditor.value && hasPermission('service_templates.use') && !items.value.length && !plan.value?.items.length)
const openId = ref<number | null>(null)
watch(openId, id => { if (id != null && fullEditor.value) void loadAssignmentGroups() })
const draggedId = ref<number | null>(null)
const dragTargetId = ref<number | null>(null)
const draggedIndex = computed(() => items.value.findIndex(item => item.editorId === draggedId.value))
const loading = ref(true)
const loadFailed = ref(false)
const lookupError = ref('')
let loadSequence = 0
const status = ref<'draft' | 'final'>('draft')
const error = ref('')
const notice = ref('')
const saving = ref(false)
const serviceTheme = ref('')
const editingTheme = ref(false)
const mainSermon = computed(() => items.value.find(item => item.itemType === 'sermon' && (item.title?.trim() || item.scriptureReference?.trim()))
  ?? items.value.find(item => item.itemType === 'sermon'))
const rosteredPreacher = computed(() => plan.value?.rosteredPreacher ?? null)
const preacherMismatch = computed(() => Boolean(mainSermon.value && rosteredPreacher.value && mainSermon.value.personId !== rosteredPreacher.value.personId &&
  (mainSermon.value.personId || mainSermon.value.personName?.trim() || mainSermon.value.assignedGroupId)))

function useRosteredPreacher() {
  const row = mainSermon.value
  const preacher = rosteredPreacher.value
  if (!row || !preacher || !fullEditor.value) return
  row.personId = preacher.personId
  row.personDisplayName = preacher.name
  row.personName = ''
  row.assignedGroupId = null
  row.assignedGroupName = null
}

const serviceFocus = computed(() => ({
  theme: serviceTheme.value.trim(),
  sermon_title: mainSermon.value?.title?.trim().slice(0, 240) ?? '',
  passage: mainSermon.value?.scriptureReference?.trim().slice(0, 240) ?? '',
}))
const hasFocus = computed(() => Object.values(serviceFocus.value).some(Boolean))
type SongOption = {
  id: number; name: string; secondaryName?: string | null; code?: string | null; songKey?: string | null
  themes?: string[]; tags?: string[]; scriptureReferences?: string[]
  serviceMatches?: ServiceSongMatch[]
  matchedThemes?: string[]; matchedTags?: string[]; matchedScripture?: string[]; titleMatch?: boolean; lyricMatch?: boolean
}
type SongUsage = { songId: number; lastUsed: string | null; timesUsedLast3Months: number }
const songMatches = ref<SongOption[]>([])
const plannedSongIds = computed(() => [...new Set(items.value
  .filter(item => item.itemType === 'song' && item.songId != null)
  .map(item => item.songId!))].sort((a, b) => a - b))
const plannedSongKey = computed(() => plannedSongIds.value.join(','))
const suggestedSongs = computed(() => {
  const planned = new Set(plannedSongIds.value)
  return songMatches.value.filter(song => !planned.has(song.id))
})
const suggestionsLoading = ref(false)
const suggestionsError = ref(false)
const insertDialog = ref<HTMLDialogElement | null>(null)
const picker = ref<HTMLDialogElement | null>(null)
const pickerSearch = ref<HTMLInputElement | null>(null)
const pickerEditorId = ref<number | null>(null)
let pickerInsert: InsertContext | undefined
const pickerTab = ref<'suggested' | 'library'>('library')
const songQuery = ref('')
const songResults = ref<SongOption[]>([])
const searchLoading = ref(false)
let priorPickerFocus: HTMLElement | null = null

function suggestionReasons(song: SongOption) {
  if (song.serviceMatches?.length) {
    const matches = [...new Set(song.serviceMatches.map(match => match.label))].slice(0, 3)
    return (song.serviceMatches.every(match => match.kind === 'lyrics') ? 'Lyric match: ' : 'Matches ') + matches.join(' · ')
  }
  const labels = [...(song.matchedScripture ?? []), ...(song.matchedThemes ?? []), ...(song.matchedTags ?? [])]
  const matches = [...new Set(labels)]
  if (matches.length) return 'Matches ' + matches.join(' · ')
  return song.titleMatch ? 'Matches service focus keywords' : song.lyricMatch ? 'Lyric match for the service focus' : ''
}

watch([serviceFocus, isTemplate, loading, plannedSongKey, canAddSongs], ([focus, templateMode, isLoading, , mayPick], _, onCleanup) => {
  songMatches.value = []
  suggestionsError.value = false
  if (templateMode || isLoading || !hasFocus.value || !mayPick) {
    suggestionsLoading.value = false
    return
  }
  const controller = new AbortController()
  suggestionsLoading.value = true
  const timer = setTimeout(async () => {
    try {
      const { data } = await axios.post<SongOption[]>(planningPath.value + '/song-suggestions', { ...focus, exclude_song_ids: plannedSongIds.value }, { signal: controller.signal })
      if (!controller.signal.aborted) songMatches.value = data
    } catch {
      if (!controller.signal.aborted) suggestionsError.value = true
    } finally {
      if (!controller.signal.aborted) suggestionsLoading.value = false
    }
  }, 300)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
})

watch(songQuery, (value, _, onCleanup) => {
  const term = value.trim()
  songResults.value = []
  lookupError.value = ''
  searchLoading.value = false
  if (term.length < 2) return
  searchLoading.value = true
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const { data } = await axios.get<{ items: SongOption[] }>(pickerPath.value + '/songs', {
        params: { ...templatePickerParams.value, search: term, page: 1, page_size: 8 }, signal: controller.signal,
      })
      if (!controller.signal.aborted) songResults.value = data.items ?? []
    } catch {
      if (!controller.signal.aborted) lookupError.value = 'Could not search the song library. Please try again.'
    } finally {
      if (!controller.signal.aborted) searchLoading.value = false
    }
  }, 250)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
})

const pickerMatches = computed(() => pickerTab.value === 'suggested' ? suggestedSongs.value : songResults.value)
const usageBefore = computed(() => plan.value?.occurrence.date ?? null)
const usageBySong = ref<Record<string, SongUsage>>({})
const unavailableUsage = ref<Record<string, boolean>>({})
const fetchingUsage = new Set<string>()
const usageKey = (before: string | null, songId: number) => `${before ?? 'today'}:${songId}`
const visibleSongIds = computed(() => Array.from(new Set([
  ...items.value.filter(item => item.itemType === 'song' && item.songId).map(item => item.songId!),
  ...songResults.value.map(song => song.id),
  ...suggestedSongs.value.map(song => song.id),
])))

watch([usageBefore, visibleSongIds, canEditPlan], async ([before, ids, editable]) => {
  if (isTemplate.value || !editable || !before) return
  const key = (songId: number) => usageKey(before, songId)
  const missing = ids.filter(id => !usageBySong.value[key(id)] && !fetchingUsage.has(key(id)))
  missing.forEach(id => fetchingUsage.add(key(id)))
  for (let offset = 0; offset < missing.length; offset += 100) {
    const batch = missing.slice(offset, offset + 100)
    const params = new URLSearchParams()
    batch.forEach(id => params.append('song_ids', String(id)))
    try {
      const response = await axios.get<SongUsage[]>(planningPath.value + '/song-usage', { params })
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
  if (isTemplate.value || !canEditPlan.value) return ''
  const key = usageKey(usageBefore.value, songId)
  const usage = usageBySong.value[key]
  if (!usage) return unavailableUsage.value[key] ? 'Song history unavailable' : 'Loading song history…'
  const last = usage.lastUsed ? `Last planned: ${dayjs(usage.lastUsed).format('D MMM YYYY')}` : 'No past service plans'
  return `${last} · In ${usage.timesUsedLast3Months} ${usage.timesUsedLast3Months === 1 ? 'service' : 'services'} in the last 3 months`
}

const personQuery = ref<Record<number, string>>({})
const personResults = ref<Record<number, { id: number; firstName?: string; lastName?: string; preferredName?: string; profileImage?: { id?: number | string | null } | null; externalImageUrl?: string | null }[]>>({})

const changingReader = ref<number | null>(null)
const readerOptions = ref<DutyOption[]>([])
const readerRevision = ref<number | null>(null)
const proposedReader = ref<number | ''>('')
const guestReader = ref('')
const readersLoading = ref(false)
const readerError = ref('')
let readerLookup = 0

function closeReaderPicker() {
  readerLookup++
  changingReader.value = null
  readerOptions.value = []
  readerRevision.value = null
  proposedReader.value = ''
  guestReader.value = ''
  readerError.value = ''
  readersLoading.value = false
}

const seriesId = computed(() => String(route.params.seriesId))
const date = computed(() => String(route.params.date || ''))
const planningPath = computed(() => '/events/occurrences/' + encodeURIComponent(seriesId.value) + '/' + encodeURIComponent(date.value) + '/planning')
const pickerPath = computed(() => isTemplate.value ? '/service-plan-templates/planning' : planningPath.value)
const templatePickerParams = computed(() => props.namedTemplate && namedTemplateId.value ? { template_id: namedTemplateId.value }
  : props.template ? { series_id: seriesId.value } : {})

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadFailed.value = false
  error.value = ''
  lookupError.value = ''
  closeReaderPicker()
  notice.value = ''
  openId.value = null
  showSongValidation.value = false
  closeTemplatePanel()
  templateName.value = ''
  appliedNamedTemplate.value = ''
  plan.value = null
  serviceLeader.value = null
  serviceTheme.value = ''
  groupState.value = 'idle'
  groupOptions.value = []
  worshipTeamGroupId.value = null
  editingTheme.value = false
  insertDialog.value?.close()
  picker.value?.close()
  savedDraftSnapshot.value = ''
  autosaveError.value = ''
  autosaveConfirmed.value = false
  items.value = []
  sectionAnchor.value = null
  sectionDialog.value?.close()
  removeTargetId.value = null
  removeDialog.value?.close()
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
    serviceTheme.value = loadedPlan.serviceTheme ?? ''
    worshipTeamGroupId.value = loadedPlan.worshipTeamGroupId ?? null
    if (loadedPlan.canEdit) void loadAssignmentGroups()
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

function planSnapshot(theme: string | null, rows: PlanItem[], worshipTeamId: number | null, effectiveTeamId: number | null) {
  return JSON.stringify({ theme: theme?.trim() || '', worshipTeamId, items: rows.map(item => planItemPayload(item, effectiveTeamId)) })
}
const draftSnapshot = computed(() => planSnapshot(serviceTheme.value, items.value, worshipTeamGroupId.value, effectiveWorshipTeamId.value))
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
  const theme = serviceTheme.value.trim() || null
  const teamId = worshipTeamGroupId.value
  const series = seriesId.value
  const originalDate = date.value
  autosaving.value = true
  autosaveError.value = ''
  const write = async () => {
    let savedSuccessfully = false
    try {
      const saved = await eventsApi.savePlan(series, originalDate, 'draft', editedItems, theme, teamId, undefined, effectiveWorshipTeamId.value)
      if (context === loadSequence) {
        plan.value = saved
        // Carry back the link/version without replacing text typed during this request.
        editedItems.forEach((sent, index) => {
          const result = saved.items[index]
          const row = items.value.find(current => current.editorId === sent.editorId)
          if (row && result) row.id = result.id
          if (sent.itemType === 'corporate_reading' && result?.itemType === 'corporate_reading') {
            const current = items.value.find(row => row.editorId === sent.editorId)
            const unchanged = current && current.personId === sent.personId && current.personName === sent.personName &&
              current.rosterAssignmentId === sent.rosterAssignmentId && current.assignedGroupId === sent.assignedGroupId
            const fields = { personId: result.personId, personDisplayName: result.personDisplayName, rosterAssignmentId: result.rosterAssignmentId }
            Object.assign(sent, fields)
            if (unchanged) Object.assign(current, fields)
          }
          if (sent.itemType !== 'sermon' || result?.itemType !== 'sermon') return
          const fields = { sermonId: result.sermonId, sermonRevision: result.sermonRevision,
            sermonSeriesName: result.sermonSeriesName, sermonYoutubeUrl: result.sermonYoutubeUrl }
          const current = items.value.find(row => row.editorId === sent.editorId)
          const unchanged = current && current.personId === sent.personId && current.personName === sent.personName
          const preacher = { personId: result.personId, personName: result.personName ?? '', personDisplayName: result.personDisplayName }
          Object.assign(sent, fields, preacher)
          if (current) Object.assign(current, fields, unchanged ? preacher : {})
        })
        savedDraftSnapshot.value = planSnapshot(theme, editedItems, teamId, serviceWorshipTeam(saved, teamId)?.id ?? null)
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

watch([items, effectiveWorshipTeamId], () => {
  for (const item of items.value) {
    if (item.assignmentResponse && !currentAssignmentResponse(item, effectiveWorshipTeamId.value)) item.assignmentResponse = null
  }
}, { deep: true })
watch(draftSnapshot, scheduleAutosave)
watch(() => route.fullPath, load, { immediate: true })
onBeforeRouteLeave(protectNavigation)
onBeforeRouteUpdate(protectNavigation)
const narrowScreen = window.matchMedia?.('(width < 40rem)')
const compactActions = ref(narrowScreen?.matches ?? false)
function updateActions() {
  compactActions.value = narrowScreen?.matches ?? false
}
onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  narrowScreen?.addEventListener('change', updateActions)
})
onUnmounted(() => {
  narrowScreen?.removeEventListener('change', updateActions)
  clearAutosaveTimer()
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

const total = computed(() => items.value.reduce((sum, item) => sum + scheduledMinutes(item), 0))

type InsertContext = { after?: number | null; section?: EditorItem; during?: EditorItem }
const layoutKey = () => globalThis.crypto?.randomUUID?.() ?? ('row-' + Date.now().toString(36) + '-' + (++nextEditorId).toString(36))


const sectionStartIndex = computed(() => items.value.findIndex(item => item.editorId === sectionAnchor.value))

function startSection(item: EditorItem, close: () => void) {
  close()
  openId.value = null
  sectionAnchor.value = item.editorId
  const index = sectionStartIndex.value
  if (!canEndSection(blockEnd(items.value, index) + 1)) {
    void nameSection(index)
    return
  }
  void nextTick(() => document.querySelector<HTMLButtonElement>('[data-section-end]:not(:disabled)')?.focus())
}

function canEndSection(index: number) {
  return sectionRangeEnd(items.value, sectionStartIndex.value, index) !== null
}

async function nameSection(index: number) {
  const start = sectionStartIndex.value
  const last = sectionRangeEnd(items.value, start, index)
  if (last === null) return
  sectionRange.value = items.value.slice(start, last + 1).map(row => row.editorId)
  sectionTarget.value = null
  sectionTitle.value = ''
  sectionAnchor.value = null
  await nextTick()
  sectionDialog.value?.showModal()
}

async function renameSection(item: EditorItem, close: () => void) {
  close()
  sectionAnchor.value = null
  sectionRange.value = []
  sectionTarget.value = item.sectionId ?? null
  sectionTitle.value = item.sectionTitle ?? ''
  await nextTick()
  sectionDialog.value?.showModal()
}

function saveSection() {
  const title = sectionTitle.value.trim()
  if (!title || !fullEditor.value || saving.value) return
  const id = sectionTarget.value ?? layoutKey()
  for (const item of items.value) {
    if (sectionTarget.value ? item.sectionId === id : sectionRange.value.includes(item.editorId)) {
      item.sectionId = id
      item.sectionTitle = title
    }
  }
  sectionAnchor.value = null
  sectionDialog.value?.close()
}

function removeSection(id: string | null | undefined, close: () => void) {
  close()
  for (const item of items.value) if (item.sectionId === id) {
    item.sectionId = null
    item.sectionTitle = null
  }
}

function detachSong(index: number, close: () => void) {
  close()
  const song = items.value[index]
  if (!song?.duringItemKey) return
  const anchor = items.value.findIndex(item => item.timingKey === song.duringItemKey)
  const end = blockEnd(items.value, anchor)
  items.value.splice(index, 1)
  song.duringItemKey = null
  items.value.splice(end, 0, song)
}

function canRemoveItem(item: EditorItem) {
  return canEditRow(item) && (fullEditor.value || (!item.sectionId && !item.duringItemKey))
}

async function requestRemoveItem(item: EditorItem, close?: () => void) {
  if (!canRemoveItem(item) || saving.value) return
  close?.()
  removeTargetId.value = item.editorId
  await nextTick()
  if (removeTargetId.value === item.editorId) removeDialog.value?.show()
}

function confirmRemoveItem() {
  const row = removeTarget.value
  if (!row || !canRemoveItem(row) || saving.value) return
  items.value = removePlanRow(items.value, items.value.findIndex(item => item.editorId === row.editorId))
  if (sectionAnchor.value === row.editorId) sectionAnchor.value = null
  if (openId.value === row.editorId) openId.value = null
  removeDialog.value?.close()
}

const addItem = (type: PlanItemType, context?: InsertContext, reveal = true) => {
  if (type === 'song' ? !canAddSongs.value : !fullEditor.value) return null
  if (templatePanel.value === 'pick') closeTemplatePanel()
  const preset = PLAN_ITEM_TYPES.find((entry) => entry.value === type)
  const editorId = ++nextEditorId
  const afterId = context?.after
  const anchor = typeof afterId === 'number' ? items.value.findIndex(item => item.editorId === afterId) : -1
  if (context?.during && !context.during.timingKey) context.during.timingKey = layoutKey()
  const index = afterId === null ? 0 : anchor >= 0 ? blockEnd(items.value, anchor) + 1 : items.value.length
  items.value.splice(index, 0, {
    editorId,
    itemType: type,
    sectionId: context?.section?.sectionId,
    sectionTitle: context?.section?.sectionTitle,
    duringItemKey: context?.during?.timingKey,
    title: '',
    ...(type === 'sermon' && !isTemplate.value && !items.value.some(item => item.itemType === 'sermon') && rosteredPreacher.value
      ? { personId: rosteredPreacher.value.personId, personDisplayName: rosteredPreacher.value.name }
      : {}),
    durationMinutes: preset?.defaultMinutes ?? 5,
    personName: '',
    songKey: '',
    scriptureReference: '',
    notes: '',
  })
  openId.value = editorId
  if (reveal) void revealPlanItem(editorId)
  return editorId
}

async function revealPlanItem(editorId: number, focus = true) {
  openId.value = editorId
  await nextTick()
  const row = document.getElementById('plan-row-' + editorId)
  row?.scrollIntoView({ block: 'nearest' })
  if (focus) document.getElementById('plan-toggle-' + editorId)?.focus({ preventScroll: true })
}

const sundayView = ref<InstanceType<typeof ServiceSundayView> | null>(null)
let insertContext: InsertContext | undefined
const insertLabel = ref('')

async function openRowInsert(index: number, position: 'above' | 'below', close: () => void) {
  const row = items.value[index]
  if (!row || saving.value || !fullEditor.value || draggedId.value !== null) return
  insertContext = { after: position === 'above' ? items.value[index - 1]?.editorId ?? null : row.editorId, section: row }
  insertLabel.value = (position === 'above' ? 'Above ' : 'Below ') +
    (row.title || row.songName || (songNeedsTitle(row) ? 'Song to be chosen' : planItemLabel(row.itemType)))
  close()
  await nextTick()
  insertDialog.value?.showModal()
}

function openAppendDialog() {
  insertContext = undefined
  insertLabel.value = items.value.length ? 'At the end of the running order' : 'Start the running order'
  insertDialog.value?.showModal()
}

function insertItem(type: PlanItemType) {
  insertDialog.value?.close()
  if (type === 'song') void openSongPicker(null, undefined, insertContext)
  else addItem(type, insertContext)
}

const move = (index: number, direction: number) => reorder(index, direction > 0 ? blockEnd(items.value, index) + 1 : index - 1)

const reorder = (index: number, target: number) => {
  if (!fullEditor.value || index < 0 || index === target || saving.value) return
  if (target < 0 || target >= items.value.length) return
  items.value = movePlanBlock(items.value, index, target)
}

const clearDrag = () => {
  draggedId.value = null
  dragTargetId.value = null
}

const startDrag = (event: DragEvent, editorId: number) => {
  clearDrag()
  if (saving.value || !fullEditor.value || items.value.find(item => item.editorId === editorId)?.duringItemKey) {
    event.preventDefault()
    return
  }
  draggedId.value = editorId
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(editorId))
  }
}

const dragOver = (event: DragEvent, index: number) => {
  const source = draggedIndex.value
  if (source < 0 || saving.value || source === index || index < 0 || index >= items.value.length) {
    dragTargetId.value = null
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragTargetId.value = items.value[index].editorId
}

const dragLeave = (event: DragEvent, editorId: number) => {
  const row = event.currentTarget
  if (row instanceof HTMLElement && event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return
  if (dragTargetId.value === editorId) dragTargetId.value = null
}

function gapTarget(boundary: number) {
  return draggedIndex.value < boundary ? boundary - 1 : boundary
}

function leaveGap(event: DragEvent) {
  const gap = event.currentTarget
  if (gap instanceof HTMLElement && event.relatedTarget instanceof Node && gap.contains(event.relatedTarget)) return
  dragTargetId.value = null
}

const dropOn = (event: DragEvent, index: number) => {
  const source = draggedIndex.value
  if (source < 0) return
  event.preventDefault()
  clearDrag()
  reorder(source, index)
}

const save = async (nextStatus: 'draft' | 'final' = status.value) => {
  if (!canEditPlan.value || saving.value || loading.value || loadFailed.value) return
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
      const reviewed = nextStatus === 'final' ? rosteredPreacher.value : null
      if (draftWrite) await draftWrite
      const saved = await eventsApi.savePlan(seriesId.value, date.value, nextStatus, items.value, serviceTheme.value.trim() || null, worshipTeamGroupId.value,
        reviewed ? { assignmentId: reviewed.assignmentId, revision: reviewed.revision } : undefined, effectiveWorshipTeamId.value)
      if (request !== loadSequence) return
      plan.value = saved
      appliedNamedTemplate.value = ''
      serviceTheme.value = saved.serviceTheme ?? ''
      worshipTeamGroupId.value = saved.worshipTeamGroupId ?? null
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

async function editTheme() {
  editingTheme.value = true
  await nextTick()
  document.getElementById('service-theme')?.focus()
}

async function editSermon() {
  if (mainSermon.value) openId.value = mainSermon.value.editorId
  else addItem('sermon')
  await nextTick()
  const field = document.getElementById('plan-title-' + openId.value)
  field?.scrollIntoView({ block: 'center' })
  field?.focus({ preventScroll: true })
}

async function openSongPicker(editorId: number | null = null, recommendedId?: number, context?: InsertContext) {
  if (saving.value || (editorId == null ? !canAddSongs.value : !items.value.some(item => item.editorId === editorId && canEditRow(item)))) return
  priorPickerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  pickerEditorId.value = editorId
  pickerInsert = context
  songQuery.value = ''
  pickerTab.value = !isTemplate.value && hasFocus.value ? 'suggested' : 'library'
  picker.value?.showModal()
  await nextTick()
  if (recommendedId) {
    const target = document.getElementById('pick-song-' + recommendedId)
    target?.focus()
  } else pickerSearch.value?.focus()
}

function closeSongPicker() {
  songQuery.value = ''
  pickerEditorId.value = null
  pickerInsert = undefined
  priorPickerFocus?.focus()
  priorPickerFocus = null
}

function selectPickerSong(song: SongOption) {
  const isNew = pickerEditorId.value === null
  const editorId = pickerEditorId.value ?? addItem('song', pickerInsert, false)
  const item = items.value.find(item => item.editorId === editorId)
  if (!item) return
  const previousDefault = item.songDefaultKey
  if (!item.songKey || (previousDefault && item.songKey === previousDefault)) item.songKey = song.songKey || ''
  item.songId = song.id
  item.songName = song.name
  item.songDefaultKey = song.songKey
  item.title = song.name
  closeSongPickerForItem(isNew ? item.editorId : null)
}

function clearLibrarySong(item: EditorItem) {
  if (item.songDefaultKey === item.songKey) item.songKey = ''
  item.songId = null
  item.songName = null
  item.songDefaultKey = null
  item.title = ''
}

function closeSongPickerForItem(editorId: number | null) {
  const dialog = picker.value
  if (editorId != null) {
    if (dialog?.open) dialog.addEventListener('close', () => void revealPlanItem(editorId), { once: true })
    else void revealPlanItem(editorId)
  }
  dialog?.close()
}

function addBlankSong() {
  const editorId = pickerEditorId.value === null ? addItem('song', pickerInsert, false) : null
  closeSongPickerForItem(editorId)
}

const searchPeople = async (index: number) => {
  lookupError.value = ''
  const term = personQuery.value[index] || ''
  personResults.value[index] = []
  if (term.trim().length < 2) {
    return
  }
  try {
    const response = await axios.get(pickerPath.value + '/people', { params: { ...templatePickerParams.value, full_name: term } })
    if (personQuery.value[index] === term && items.value.some(item => item.editorId === index)) personResults.value[index] = response.data.items ?? []
  } catch {
    if (personQuery.value[index] === term) lookupError.value = 'Could not search the people directory. Please try again.'
  }
}

const coverageGaps = computed(() => (plan.value?.rosterCoverage ?? []).filter(entry =>
  entry.state === 'cover' || entry.state === 'unassigned' || entry.duties.some(duty => duty.needsCover)
))
const leaderNeedsReview = computed(() => Boolean(plan.value?.leaderReview ||
  (plan.value?.leadingMinistryId && (!serviceLeader.value || ['declined', 'unavailable'].includes(plan.value.leaderReply ?? '')))))
const awaitingRosterReplies = computed(() => (plan.value?.rosterDuties ?? []).filter(
  duty => duty.personId && duty.responseExpected === true && !duty.response,
).length)
const eligibleReaders = computed(() => (plan.value?.rosterDuties ?? []).filter(duty =>
  duty.planItemKind === 'reading' && duty.personId !== null && duty.response !== 'declined' && duty.response !== 'withdrawn'))
const rosterChoices = (item: PlanItem) => eligibleReaders.value.filter(duty =>
  !items.value.some(other => other !== item && other.rosterAssignmentId === duty.id))
function assignRosterReader(item: PlanItem, dutyId: number) {
  const duty = rosterChoices(item).find(choice => choice.id === dutyId)
  if (!duty?.personId || !fullEditor.value || saving.value || plan.value?.occurrence.status === 'cancelled') return false
  item.personId = duty.personId
  item.personName = ''
  item.personDisplayName = duty.personName
  item.rosterAssignmentId = duty.id
  return true
}
function pickRosterReader(item: PlanItem, event: Event) {
  assignRosterReader(item, Number((event.target as HTMLSelectElement).value))
}
const readerConflicts = computed(() => {
  const readings = items.value.filter(item => item.itemType === 'corporate_reading')
  return readings.flatMap(item => {
    if (item.assignedGroupId || (!item.personId && !item.personName?.trim())) return []
    const choices = rosterChoices(item)
    const linked = choices.find(duty => duty.id === item.rosterAssignmentId)
    const match = linked ?? (readings.length === 1 && eligibleReaders.value.length === 1 ? choices[0] : undefined)
    if ((match && match.personId !== item.personId) || (item.rosterAssignmentId && !match)) {
      return [{ item, match, assigned: item.personDisplayName || item.personName || 'Current reader' }]
    }
    return []
  })
})
async function useRosteredReader(item: PlanItem, dutyId: number) {
  const alreadyEditing = hasUnsavedPlan.value
  if (!assignRosterReader(item, dutyId) || status.value !== 'final') return
  if (alreadyEditing) {
    notice.value = 'Reader updated. Save the final plan to keep this change.'
  } else {
    await save('final')
  }
}

const isReading = (item: PlanItem) => item.itemType === 'reading' || item.itemType === 'corporate_reading'

function changeReadingType(item: PlanItem, event: Event) {
  const type = (event.target as HTMLSelectElement).value
  if (type !== 'reading' && type !== 'corporate_reading') return
  if (item.itemType === type) return
  item.itemType = type
  if (type === 'reading') item.rosterAssignmentId = null
  closeReaderPicker()
}

function canChangeRosterReader(item: PlanItem) {
  return !isTemplate.value && !rosterManaged('corporate-bible-reading') && item.itemType === 'corporate_reading' && !!item.rosterAssignmentId &&
    eligibleReaders.value.some(duty => duty.id === item.rosterAssignmentId) && plan.value?.occurrence.status !== 'cancelled'
}

async function openReaderPicker(item: EditorItem) {
  closeReaderPicker()
  changingReader.value = item.editorId
  personQuery.value[item.editorId] = ''
  personResults.value[item.editorId] = []
  if (!canChangeRosterReader(item)) return
  const context = ++readerLookup
  readersLoading.value = true
  try {
    // The roster lookup is tied to a saved reading, including when autosave just added it.
    if (status.value === 'draft' && !(await flushDraft())) throw new Error('draft not saved')
    if (context !== readerLookup) return
    if (!item.id || !item.rosterAssignmentId) throw new Error('reading not saved')
    const result = await rostersApi.readerOptions(seriesId.value, date.value, item.id, item.rosterAssignmentId)
    if (context !== readerLookup) return
    readerOptions.value = result.people
    readerRevision.value = result.revision
  } catch (err) {
    if (context === readerLookup) readerError.value = detail(err, "Couldn't load the ministry readers. You can still look up a substitute below.")
  } finally {
    if (context === readerLookup) readersLoading.value = false
  }
}

async function replaceRosterReader(item: EditorItem) {
  const personId = proposedReader.value
  const revision = readerRevision.value
  if (!personId || !revision || !item.rosterAssignmentId || !fullEditor.value || saving.value) return
  readerError.value = ''
  if (status.value === 'final' && hasUnsavedPlan.value) {
    readerError.value = 'Save your pending changes before changing the rostered reader.'
    return
  }
  if (status.value === 'draft' && !(await flushDraft())) {
    readerError.value = 'Save the draft before changing the rostered reader.'
    return
  }
  if (!item.id || changingReader.value !== item.editorId || !items.value.includes(item)) return
  const context = loadSequence
  saving.value = true
  try {
    const saved = await rostersApi.replaceReader(seriesId.value, date.value, item.id, item.rosterAssignmentId, revision, personId)
    if (context !== loadSequence) return
    const updated = saved.items.find(row => row.id === item.id)
    if (!updated) return
    plan.value = saved
    Object.assign(item, { personId: updated.personId, personName: updated.personName ?? '',
      personDisplayName: updated.personDisplayName, rosterAssignmentId: updated.rosterAssignmentId,
      assignmentResponse: updated.assignmentResponse })
    savedDraftSnapshot.value = planSnapshot(saved.serviceTheme ?? '', saved.items, saved.worshipTeamGroupId ?? null,
      serviceWorshipTeam(saved, saved.worshipTeamGroupId ?? null)?.id ?? null)
    notice.value = 'Reader updated on the plan and ministry roster.'
    closeReaderPicker()
  } catch (err) {
    if (context === loadSequence) readerError.value = detail(err, "Couldn't update the rostered reader. Try reopening this picker.")
  } finally {
    saving.value = false
    scheduleAutosave()
  }
}

function useGuestReader(item: EditorItem) {
  const name = guestReader.value.trim()
  if (!name || saving.value) return
  item.personId = null
  item.personName = name
  item.personDisplayName = name
  item.rosterAssignmentId = null
  closeReaderPicker()
}

const choosePerson = (index: number, person: { id: number; firstName?: string; lastName?: string; preferredName?: string }) => {
  const item = items.value[index]
  item.rosterAssignmentId = null
  item.personId = person.id
  item.personName = ''
  item.personDisplayName = [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ')
  personResults.value[item.editorId] = []
  personQuery.value[item.editorId] = ''
  if (changingReader.value === item.editorId) closeReaderPicker()
}

const clearPerson = (index: number) => {
  items.value[index].rosterAssignmentId = null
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

async function loadBookletRequest() {
  if (status.value === 'draft' && !(await flushDraft())) throw new Error('Save the draft before downloading its booklets.')
  return { seriesId: seriesId.value, date: date.value }
}

const plannedStart = (index: number) => {
  const start = plan.value?.occurrence.startTime
  if (!start) return ''
  const [hours, minutes] = start.split(':').map(Number)
  const elapsed = durationBefore(items.value, index)
  const totalMinutes = hours * 60 + minutes + elapsed
  return formatTime(`${String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`)
}

const printPlan = () => window.print()
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <Toaster :message="notice" type="success" :show="Boolean(notice)" :timeout="2500" @close="notice = ''" />

  <RemoveServiceItemDialog ref="removeDialog"
    :item-name="removeTarget?.title?.trim() || removeTarget?.songName || (removeTarget ? planItemLabel(removeTarget.itemType) : '')"
    :concurrent-songs="concurrentSongs" :busy="saving" @confirm="confirmRemoveItem" @close="removeTargetId = null" />

  <dialog ref="sectionDialog" aria-labelledby="plan-section-title"
    class="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl backdrop:bg-slate-900/55">
    <form class="space-y-4" @submit.prevent="saveSection">
      <h2 id="plan-section-title" class="text-lg font-semibold">{{ sectionTarget ? 'Rename section' : 'Name this section' }}</h2>
      <label class="block text-sm">Section heading
        <input v-model="sectionTitle" class="app-field mt-1" placeholder="e.g. Opening" maxlength="80" required autofocus />
      </label>
      <div class="flex justify-end gap-3">
        <button type="button" class="app-link-btn" @click="sectionDialog?.close()">Cancel</button>
        <Button type="submit" :disabled="!sectionTitle.trim()">Save section</Button>
      </div>
    </form>
  </dialog>

  <dialog ref="insertDialog" aria-labelledby="insert-plan-heading"
    class="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl backdrop:bg-slate-900/55">
    <div class="flex items-start justify-between gap-3">
      <div><h2 id="insert-plan-heading" class="text-xl font-bold text-slate-900">Add item here</h2>
        <p class="mt-1 break-words text-sm text-slate-600">{{ insertLabel }}</p></div>
      <button type="button" class="app-link-btn shrink-0" @click="insertDialog?.close()">Cancel</button>
    </div>
    <div class="mt-4 grid grid-cols-2 gap-2">
      <button v-for="type in PLAN_ITEM_TYPES" :key="type.value" type="button"
        class="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50"
        @click="insertItem(type.value)">
        <ServiceItemIcon :type="type.value" class="size-4 shrink-0 text-indigo-600" />{{ type.label }}
      </button>
    </div>
  </dialog>
  <dialog ref="picker" aria-labelledby="service-song-picker-title" @close="closeSongPicker" @keydown.esc.prevent="picker?.close()"
    class="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl backdrop:bg-slate-900/55 sm:p-6">
    <div class="flex items-start justify-between gap-4">
      <div><h2 id="service-song-picker-title" class="text-xl font-bold">Choose a song</h2>
        <p class="text-sm text-slate-600">{{ isTemplate ? 'For this template' : 'For this service plan' }}</p></div>
      <button type="button" class="app-toolbar-btn" aria-label="Close song picker" @click="picker?.close()">✕</button>
    </div>
    <label class="sr-only" for="service-song-search">Search song library</label>
    <input id="service-song-search" ref="pickerSearch" v-model="songQuery" type="search" autocomplete="off"
      class="app-field mt-3" placeholder="Search by title, code, lyrics, tags or Scripture" @input="pickerTab = 'library'" />
    <div v-if="!isTemplate && hasFocus" class="mt-2 flex gap-4 border-b border-slate-200 text-sm">
      <button type="button" class="border-b-2 py-2" :class="pickerTab === 'suggested' ? 'border-indigo-600 font-semibold text-indigo-800' : 'border-transparent text-slate-600'"
        :aria-pressed="pickerTab === 'suggested'" @click="pickerTab = 'suggested'; songQuery = ''">Consider these songs</button>
      <button type="button" class="border-b-2 py-2" :class="pickerTab === 'library' ? 'border-indigo-600 font-semibold text-indigo-800' : 'border-transparent text-slate-600'"
        :aria-pressed="pickerTab === 'library'" @click="pickerTab = 'library'; pickerSearch?.focus()">Song library</button>
    </div>
    <p v-if="pickerTab === 'suggested' && suggestionsLoading || pickerTab === 'library' && searchLoading" class="py-4 text-sm text-slate-600" role="status">Finding songs…</p>
    <p v-else-if="pickerTab === 'suggested' && suggestionsError || pickerTab === 'library' && lookupError" class="py-4 text-sm text-rose-700" role="status">{{ pickerTab === 'suggested' ? 'Song matches are unavailable. Try the song library.' : lookupError }}</p>
    <p v-else-if="!pickerMatches.length" class="py-4 text-sm text-slate-600" role="status">{{ pickerTab === 'suggested' ? 'No other songs match this service focus yet.' : songQuery.trim().length < 2 ? 'Type at least two characters to search.' : 'No songs found.' }}</p>
    <ul v-else class="mt-3 space-y-2">
      <li v-for="song in pickerMatches" :key="song.id" class="rounded-xl border border-slate-200 p-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0"><h3 class="break-words text-sm font-bold"><span v-if="song.code" class="mr-1 text-xs text-slate-600">{{ song.code }} ·</span>{{ songTitle(song) }}</h3>
            <p class="mt-0.5 text-xs text-slate-600">{{ song.songKey ? 'Key ' + song.songKey + ' · ' : '' }}{{ songUsageLabel(song.id) }}</p></div>
          <button :id="'pick-song-' + song.id" type="button" class="shrink-0 rounded-md bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
            :aria-label="'Use song: ' + song.name" @click="selectPickerSong(song)">Use song</button>
        </div>
        <p v-if="suggestionReasons(song)" class="mt-1 text-xs text-indigo-800">{{ suggestionReasons(song) }}</p>
        <ServiceSuggestionReasons v-if="pickerTab === 'suggested'" :matches="song.serviceMatches" />
        <template v-else>
          <ServiceSongLabels :themes="song.themes" :tags="song.tags" :scripture="song.scriptureReferences" />
          <PlannerSongReasons v-if="song.themes?.length || song.tags?.length || song.scriptureReferences?.length"
            :key="song.id" :song-id="song.id" />
        </template>
      </li>
    </ul>
    <button v-if="pickerEditorId === null" type="button" class="mt-4 text-sm font-semibold text-indigo-700" @click="addBlankSong">Add a blank song slot instead</button>
  </dialog>

  <div class="app-page print-hidden">
    <div class="app-page-header mx-auto max-w-6xl">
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
      <div class="flex max-w-full flex-wrap gap-2">
        <WatchOccurrence v-if="plan && !isTemplate" :series-id="seriesId" :date="date" service />
        <button v-if="plan && !isTemplate && plan.occurrence.status !== 'cancelled' && items.length" type="button" class="app-link-btn"
          :disabled="loading || loadFailed" @click="sundayView?.show()">Sunday view</button>
        <button type="button" class="app-link-btn" :disabled="loading || loadFailed" @click="printPlan">Print</button>
      </div>
    </div>

    <div class="app-page-section mx-auto max-w-6xl space-y-4 pb-10">
      <label v-if="namedTemplate && !loading && !loadFailed" class="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-700">
        Template name
        <input v-model="templateName" :disabled="saving" maxlength="120" class="app-field mt-2 max-w-lg" placeholder="e.g. Communion service" />
      </label>
      <LoadingIndicator v-if="loading" label="Loading the order of service…" />
      <p v-else-if="loadFailed" class="app-empty-state"><button type="button" class="app-link-btn" @click="load">Try loading again</button></p>
      <fieldset v-if="!loading && !loadFailed" :disabled="saving" class="min-w-0 space-y-4">
      <legend class="sr-only">Order of service editor</legend>
      <details v-if="!isTemplate && plan && (plan.leadingMinistryId || plan.rosterCoverage?.length || fullEditor || effectiveWorshipTeam || plan.rosteredWorshipTeam || plan.rosterDuties?.length || readerConflicts.length)"
        :key="plan.occurrence.key" class="rounded-xl border border-slate-200 bg-white"
        :open="leaderNeedsReview || !!readerConflicts.length || !!coverageGaps.length">
        <summary class="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">
          People &amp; rosters
          <span v-if="leaderNeedsReview" class="ml-2 text-amber-900">Check service leader</span>
          <span v-else-if="serviceLeader" class="ml-2 font-normal text-slate-600">Leader · {{ serviceLeader.name }}</span>
          <span v-if="worshipTeamName" class="ml-2 font-normal text-slate-600">Worship · {{ worshipTeamName }}</span>
          <span v-if="coverageGaps.length" class="ml-2 text-amber-900">Needs cover · {{ coverageGaps.map(entry => entry.name).join(', ') }}</span>
          <span v-if="readerConflicts.length" class="ml-2 text-amber-900">Reader mismatch</span>
          <span v-if="awaitingRosterReplies && plan.occurrence.status !== 'cancelled'" class="ml-2 inline-block rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
            {{ awaitingRosterReplies }} awaiting reply
          </span>
        </summary>
        <div class="space-y-3 px-3 pb-3">
          <ServiceLeaderPicker v-if="!loading && !loadFailed && plan?.leadingMinistryId && !isTemplate"
            :key="seriesId + ':' + date" :series-id="seriesId" :date="date" :plan="plan"
            @updated="updateLeader" />
          <ServiceRosterCoverage v-if="!isTemplate && plan && plan.rosterCoverage?.length" :plan="plan"
            :series-id="seriesId" :date="date" @updated="updateLeader" />
          <ServiceWorshipTeam v-if="!isTemplate && plan && (fullEditor || effectiveWorshipTeam || plan.rosteredWorshipTeam)"
            v-model="worshipTeamGroupId" :plan="plan" :can-edit="fullEditor && !rosterManaged('worship')" />
          <details v-if="!isTemplate && plan?.occurrence.status !== 'cancelled' && (plan?.rosterDuties?.length || readerConflicts.length)"
            class="rounded-xl border px-4 py-3" :class="readerConflicts.length ? 'border-orange-200 bg-orange-50' : 'border-sky-200 bg-sky-50'"
            :open="readerConflicts.length > 0">
            <summary class="cursor-pointer text-sm font-semibold" :class="readerConflicts.length ? 'text-orange-950' : 'text-sky-900'">Ministry roster
              <span v-if="readerConflicts.length" class="font-normal"> · Reader mismatch</span>
              <span v-else class="font-normal"> · {{ plan?.rosterDuties?.length }} scheduled</span>
            </summary>
            <ul v-if="readerConflicts.length" class="mt-2 space-y-2 text-sm text-orange-950">
              <li v-for="{ item, match, assigned } in readerConflicts" :key="item.editorId" class="flex flex-wrap items-center justify-between gap-2">
                <span><strong>{{ item.scriptureReference || item.title || 'Scripture reading' }}:</strong>
                  {{ assigned }} is on the plan<span v-if="match">; {{ match.personName }} is on the roster.</span><span v-else>, but their roster assignment is no longer available.</span>
                </span>
                <button v-if="match && fullEditor" type="button" class="rounded-md border border-orange-300 bg-white px-3 py-2 font-semibold text-orange-950 hover:bg-orange-100 disabled:opacity-50"
                  :disabled="saving" @click="useRosteredReader(item, match.id)">Use rostered reader</button>
              </li>
            </ul>
            <ul class="mt-2 space-y-1 text-sm text-slate-700">
              <li v-for="duty in plan?.rosterDuties" :key="duty.id">
                <strong>{{ duty.personName }}</strong> · {{ duty.label }} <span class="text-slate-500">({{ duty.ministry }})</span>
                <ReplyBadge v-if="duty.personId" class="ml-1" :response="duty.response" :expected="duty.responseExpected" />
                <span v-if="items.some(item => item.rosterAssignmentId === duty.id && item.personId === duty.personId)" class="text-sky-800"> · Linked</span>
              </li>
            </ul>
          </details>
        </div>
      </details>
      <section v-if="!isTemplate && plan" class="rounded-xl border border-indigo-200 border-l-4 border-l-indigo-500 bg-indigo-50/40 p-4 sm:p-5" aria-label="Sermon and service theme">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="mb-1 text-xs font-bold uppercase tracking-widest text-indigo-800">Sermon</p>
            <h2 class="break-words text-xl font-bold text-slate-900 sm:text-2xl">{{ mainSermon?.title?.trim() || (mainSermon?.scriptureReference?.trim() ? 'Sermon passage' : 'No sermon details yet') }}</h2>
            <p v-if="mainSermon?.scriptureReference?.trim()" class="mt-1 break-words font-semibold text-indigo-800">{{ mainSermon.scriptureReference }}</p>
            <button v-if="fullEditor" type="button" class="mt-1 text-sm font-semibold text-indigo-700" @click="editSermon">{{ mainSermon ? 'Edit in sermon row ↓' : '+ Add sermon details' }}</button>
            <div v-if="mainSermon?.sermonId" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <RouterLink v-if="hasAnyScope('sermons.view')" class="font-semibold text-indigo-700" :to="{ name: 'sermon-detail', params: { id: mainSermon.sermonId } }">Open in Sermons</RouterLink>
              <span v-if="mainSermon.personDisplayName" class="text-slate-600">{{ mainSermon.personDisplayName }}</span>
              <span v-if="mainSermon.sermonSeriesName" class="text-slate-600">{{ mainSermon.sermonSeriesName }}</span>
              <a v-if="mainSermon.sermonYoutubeUrl" :href="mainSermon.sermonYoutubeUrl" class="font-medium text-indigo-700" target="_blank" rel="noopener noreferrer">Watch recording</a>
            </div>
          </div>
          <div class="max-w-full text-sm">
            <label for="service-theme" class="mb-1 block text-xs text-slate-600">Service theme</label>
            <input v-if="editingTheme" id="service-theme" v-model="serviceTheme" class="app-field w-auto max-w-full" maxlength="120" placeholder="e.g. Assurance"
              @keydown.enter.prevent="editingTheme = false" @blur="editingTheme = false" />
            <p v-else-if="!fullEditor" class="font-semibold text-slate-800">{{ serviceTheme || 'Not set' }}</p>
            <button v-else type="button" class="max-w-full break-words rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800"
              @click="editTheme">{{ serviceTheme || '+ Add service theme' }}{{ serviceTheme ? ' · Edit' : '' }}</button>
          </div>
        </div>
        <div v-if="rosteredPreacher && mainSermon" class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
          :class="preacherMismatch ? 'border-orange-200 bg-orange-50 text-orange-950' : 'border-sky-200 bg-sky-50 text-sky-900'">
          <div class="min-w-0">
            <p class="font-semibold">Rostered preacher: {{ rosteredPreacher.name }}</p>
            <p v-if="preacherMismatch" class="mt-0.5">The plan lists {{ mainSermon.personDisplayName || mainSermon.personName || assignmentName(mainSermon) || 'a different preacher' }}.
              <template v-if="fullEditor">The ministry roster determines the preacher for this service.</template>
            </p>
          </div>
          <button v-if="fullEditor && !rosterManaged('preaching') && mainSermon.personId !== rosteredPreacher.personId" type="button" class="app-link-btn" @click="useRosteredPreacher">Use rostered preacher</button>
        </div>
      </section>
      <ServicePlanReadiness v-if="canEditPlan && plan && !isTemplate && plan.occurrence.status !== 'cancelled'"
        :key="seriesId + ':' + date" :items="items" :planning-path="planningPath" @edit-item="revealPlanItem" />
      <section class="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-widest text-indigo-700">{{ namedTemplate ? 'Reusable template' : template ? 'Recurring template' : 'This service only' }}</p>
            <h2 class="mt-1 text-xl font-semibold text-slate-900">Running order</h2>
            <p class="mt-1 text-sm text-slate-500">{{ items.length }} {{ items.length === 1 ? 'item' : 'items' }} · {{ total }} minutes planned</p>
          </div>
          <div class="flex flex-wrap items-center gap-2" v-if="canAddSongs || fullEditor" role="group" aria-label="Add plan items">
            <button type="button" class="app-link-btn" @click="openSongPicker()">+ Song</button>
            <button v-if="fullEditor" type="button" class="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800" @click="openAppendDialog">+ Add item</button>
          </div>
        </div>
        <details v-if="!isTemplate && hasFocus && canAddSongs" class="mt-3 border-t border-slate-200 pt-2">
          <summary class="cursor-pointer text-sm font-semibold text-indigo-800">Consider these songs
            <span v-if="suggestionsLoading" class="font-normal text-slate-600"> · finding matches…</span>
            <span v-else-if="!suggestionsError" class="font-normal text-slate-600"> · {{ suggestedSongs.length }} {{ suggestedSongs.length === 1 ? 'match' : 'matches' }}</span>
          </summary>
          <p v-if="suggestionsError" class="mt-2 text-sm text-slate-600">Song matches are unavailable. You can still search the song library.</p>
          <p v-else-if="!suggestionsLoading && !suggestedSongs.length" class="mt-2 text-sm text-slate-600">No other songs match this service focus yet.</p>
          <ul v-else class="mt-2 divide-y divide-slate-100">
            <li v-for="song in suggestedSongs.slice(0, 3)" :key="song.id" class="flex items-center justify-between gap-3 py-2">
              <div class="min-w-0"><p class="break-words font-semibold text-slate-900">{{ songTitle(song) }}</p>
                <p class="break-words text-xs text-indigo-700">{{ suggestionReasons(song) }}</p>
                <ServiceSuggestionReasons :matches="song.serviceMatches" />
              </div>
              <button type="button" class="app-link-btn shrink-0" :aria-label="'View ' + song.name" @click="openSongPicker(null, song.id)">View</button>
            </li>
          </ul>
          <button v-if="suggestedSongs.length > 3" type="button" class="app-link-btn mt-1" @click="openSongPicker()">View all matches</button>
        </details>
      </section>
      <div v-if="items.length === 0" class="app-empty-state">
        <div class="max-w-md text-center">
          <p class="text-base font-semibold text-slate-800">{{ isTemplate ? 'Build your template' : 'This plan is empty' }}</p>
          <p class="mt-1 text-sm">Add songs, readings, a sermon and the other parts of the service.</p>
          <button v-if="canCreateFromTemplate && templatePanel !== 'pick'" type="button" class="mt-4 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800" @click="showTemplates">Create from template</button>
        </div>
      </div>
      <div v-else-if="!isTemplate && fullEditor && hasPermission('service_templates.create')" class="flex flex-wrap justify-end gap-2">
        <button type="button" class="app-link-btn" @click="closeTemplatePanel(); nameForCopy = ''; templatePanel = 'save'">Save as template</button>
      </div>
      <section v-if="templatePanel" class="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="template-panel-title">
        <div class="flex items-center justify-between gap-2">
          <h3 id="template-panel-title" class="text-lg font-semibold text-slate-900">{{ templatePanel === 'pick' ? 'Create from template' : 'Save as template' }}</h3>
          <button type="button" class="app-link-btn" @click="closeTemplatePanel">Close</button>
        </div>
        <p v-if="templateError" class="mt-3 text-sm text-red-700" role="alert">{{ templateError }}</p>
        <LoadingIndicator v-if="templateBusy && templatePanel === 'pick'" variant="section" label="Loading templates…" />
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
                    <span>{{ item.title || item.songName || (songNeedsTitle(item) ? 'Song to be chosen' : planItemLabel(item.itemType)) }}<small v-if="assignmentName(item, false)" class="block text-slate-500">{{ assignmentName(item, false) }}</small></span><span class="shrink-0 text-slate-500">{{ item.durationMinutes || 0 }} min</span>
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
      <div v-if="sectionAnchor !== null" class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-900" role="status">
        <span>Choose this item only, or choose the last item in the section. The running order won’t change.</span>
        <button type="button" class="app-link-btn" @click="sectionAnchor = null">Cancel grouping</button>
      </div>
      <div v-if="items.length" class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <template v-for="(item, index) in items" :key="item.editorId">
        <h3 v-if="sectionStarts(items, index)" class="mx-2 my-1 rounded-md bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-900">{{ item.sectionTitle }}</h3>
        <article :id="'plan-row-' + item.editorId" class="group relative first:rounded-t-xl last:rounded-b-xl"
          :data-drop-position="!saving && dragTargetId === item.editorId && draggedIndex >= 0 && draggedIndex !== index ? (draggedIndex > index ? 'before' : 'after') : undefined"
          @dragover="dragOver($event, index)" @dragleave="dragLeave($event, item.editorId)" @drop="dropOn($event, index)">
          <div class="flex min-h-16 items-stretch gap-1 border-l-4 border-transparent px-2 py-1 sm:gap-2 sm:px-4"
            :class="[
              !saving && dragTargetId === item.editorId ? 'bg-indigo-50' : openId === item.editorId ? 'border-l-indigo-600 bg-indigo-50/60' : 'hover:bg-slate-50',
              draggedId === item.editorId ? 'opacity-60' : '',
              openId !== item.editorId && item.sectionId ? '!border-l-sky-200' : '',
              item.duringItemKey || sectionAnchor === item.editorId ? 'bg-sky-50/70' : '',
              index === 0 ? 'rounded-t-xl' : '',
              index === items.length - 1 && openId !== item.editorId ? 'rounded-b-xl' : '',
            ]">
            <span v-if="fullEditor && !item.duringItemKey && sectionAnchor === null" class="hidden cursor-grab select-none items-center px-1 text-slate-400 active:cursor-grabbing sm:flex" draggable="true"
              aria-hidden="true" title="Drag to reorder" @dragstart="startDrag($event, item.editorId)" @dragend="clearDrag">⠿</span>
            <span v-else-if="fullEditor && item.duringItemKey" class="hidden w-5 shrink-0 sm:block" aria-hidden="true"></span>
            <button type="button" :id="'plan-toggle-' + item.editorId" class="grid min-w-0 flex-1 grid-cols-[3.3rem_minmax(0,1fr)_2.8rem] items-center gap-1.5 text-left sm:grid-cols-[5rem_minmax(0,1fr)_minmax(7rem,0.7fr)_3.2rem] sm:gap-4" :aria-expanded="openId === item.editorId" :aria-controls="'plan-fields-' + item.editorId" @click="canEditRow(item) && (openId = openId === item.editorId ? null : item.editorId)">
              <span class="text-xs font-medium tabular-nums text-slate-600 sm:text-sm">
                <svg v-if="item.duringItemKey" viewBox="0 0 24 24" class="size-4 text-sky-700" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5v10h13m-4-4 4 4-4 4"/></svg>
                <template v-else>{{ plannedStart(index) || String(index + 1).padStart(2, '0') }}</template>
              </span>
              <span class="flex min-w-0 items-start gap-1.5 py-1 sm:gap-2">
                <ServiceItemIcon :type="item.itemType" class="mt-0.5 size-4 shrink-0 text-slate-500" />
                <span class="min-w-0">
                  <span class="block break-words text-sm font-semibold text-slate-900 sm:block sm:truncate">{{ item.title || item.songName || (songNeedsTitle(item) ? 'Song to be chosen' : planItemLabel(item.itemType)) }}</span>
                  <span v-if="item.duringItemKey" class="block text-xs font-semibold text-sky-800">{{ timingLabel(items, item) }}</span>
                  <span v-if="item.itemType === 'song' && item.songId" class="block text-xs text-slate-600">{{ songUsageLabel(item.songId) }}</span>
                  <span v-if="showSongValidation && songNeedsTitle(item)" class="block text-xs font-medium text-red-700">Needs a song or title</span>
                  <span class="block truncate text-xs text-slate-500">{{ planItemLabel(item.itemType) }}<template v-if="item.songKey"> · {{ item.songKey }}</template><template v-if="item.scriptureReference"> · {{ item.scriptureReference }}</template></span>
                  <span v-if="item.leaderCue?.trim()" class="block truncate text-xs font-medium text-indigo-700">Cue: {{ item.leaderCue }}</span>
                  <span v-if="assignmentName(item)" class="block break-words text-xs text-slate-600 sm:hidden">{{ assignmentName(item) }}</span>
                </span>
              </span>
              <span class="hidden truncate text-sm text-slate-600 sm:block">{{ assignmentName(item) || '—' }}</span>
              <span class="text-right text-xs tabular-nums text-slate-500">{{ item.duringItemKey ? '—' : (item.durationMinutes || 0) + ' min' }}</span>
            </button>
            <div v-if="fullEditor" class="flex shrink-0 items-center gap-0.5 pl-1">
              <button v-if="sectionAnchor !== null && canEndSection(index)" type="button" data-section-end
                class="rounded-md bg-sky-100 px-2 py-1 text-xs font-semibold text-sky-900" @click="nameSection(index)">{{ sectionAnchor === item.editorId ? 'This item only' : 'End here' }}</button>
              <button v-if="!compactActions && !item.duringItemKey && sectionAnchor === null" type="button" class="plan-row-action" :disabled="index === 0" :aria-label="'Move item ' + (index + 1) + ' up'" @click="move(index, -1)">↑</button>
              <button v-if="!compactActions && !item.duringItemKey && sectionAnchor === null" type="button" class="plan-row-action" :disabled="blockEnd(items, index) === items.length - 1" :aria-label="'Move item ' + (index + 1) + ' down'" @click="move(index, 1)">↓</button>
              <Menu v-if="sectionAnchor === null" as="div" class="relative flex shrink-0 items-center">
                <MenuButton type="button" class="plan-row-action"
                  :aria-label="'Actions for item ' + (index + 1)" title="Item actions"
                  :disabled="saving || draggedId !== null">
                  <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true">
                    <circle cx="12" cy="5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="19" r="1.7" />
                  </svg>
                </MenuButton>
                <MenuItems class="absolute right-0 top-full z-20 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg focus:outline-none">
                  <MenuItem v-if="compactActions && !item.duringItemKey" as="template" v-slot="{ active }" :disabled="index === 0">
                    <button type="button" class="block w-full rounded-md px-3 py-2 text-left text-sm font-medium disabled:opacity-40"
                      :disabled="index === 0" :class="active ? 'bg-indigo-50 text-indigo-800' : 'text-slate-800'"
                      @click="move(index, -1)">Move up</button>
                  </MenuItem>
                  <MenuItem v-if="compactActions && !item.duringItemKey" as="template" v-slot="{ active }" :disabled="blockEnd(items, index) === items.length - 1">
                    <button type="button" class="block w-full rounded-md px-3 py-2 text-left text-sm font-medium disabled:opacity-40"
                      :disabled="blockEnd(items, index) === items.length - 1" :class="active ? 'bg-indigo-50 text-indigo-800' : 'text-slate-800'"
                      @click="move(index, 1)">Move down</button>
                  </MenuItem>
                  <MenuItem v-if="!item.duringItemKey" as="template" v-slot="{ active, close }">
                    <button type="button" class="block w-full rounded-md px-3 py-2 text-left text-sm font-medium"
                      :class="active ? 'bg-indigo-50 text-indigo-800' : 'text-slate-800'"
                      @click="openRowInsert(index, 'above', close)">Add item above</button>
                  </MenuItem>
                  <MenuItem v-if="!item.duringItemKey" as="template" v-slot="{ active, close }">
                    <button type="button" class="block w-full rounded-md px-3 py-2 text-left text-sm font-medium"
                      :class="active ? 'bg-indigo-50 text-indigo-800' : 'text-slate-800'"
                      @click="openRowInsert(index, 'below', close)">Add item below</button>
                  </MenuItem>
                  <MenuItem v-if="!item.sectionId && !item.duringItemKey" as="template" v-slot="{ close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm focus:bg-sky-50" @click="startSection(item, close)">Group into a section</button>
                  </MenuItem>
                  <MenuItem v-if="item.sectionId && !item.duringItemKey" as="template" v-slot="{ close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm focus:bg-sky-50" @click="renameSection(item, close)">Rename section</button>
                  </MenuItem>
                  <MenuItem v-if="item.sectionId && !item.duringItemKey" as="template" v-slot="{ close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm focus:bg-sky-50" @click="removeSection(item.sectionId, close)">Remove section heading</button>
                  </MenuItem>
                  <MenuItem v-if="item.itemType !== 'song' && !item.duringItemKey" as="template" v-slot="{ close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm focus:bg-sky-50" @click="close(); openSongPicker(null, undefined, { after: item.editorId, section: item, during: item })">Add song during this item</button>
                  </MenuItem>
                  <MenuItem v-if="item.duringItemKey" as="template" v-slot="{ close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm focus:bg-sky-50" @click="detachSong(index, close)">Make song a separate item</button>
                  </MenuItem>
                  <MenuItem v-if="canRemoveItem(item)" as="template" v-slot="{ active, close }">
                    <button type="button" class="w-full rounded-md px-3 py-2 text-left text-sm font-medium text-rose-700"
                      :class="active ? 'bg-rose-50' : ''" :disabled="saving" @click="requestRemoveItem(item, close)">Remove item</button>
                  </MenuItem>
                </MenuItems>
              </Menu>
            </div>
          </div>
          <div v-show="openId === item.editorId && canEditRow(item)" :id="'plan-fields-' + item.editorId" class="space-y-3 border-t border-indigo-100 bg-indigo-50/40 px-4 py-4 sm:px-8">
        <div v-if="item.itemType === 'song'" class="space-y-2">
          <p v-if="item.songId" class="text-sm text-gray-800">
            {{ item.songName || item.title }}
            <span class="block text-xs text-slate-600">{{ songUsageLabel(item.songId) }}</span>
            <button type="button" class="mt-1 text-sm font-semibold text-indigo-700" @click="openSongPicker(item.editorId)">Change song</button>
            <button type="button" class="ml-3 mt-1 text-sm text-slate-600" @click="clearLibrarySong(item)">Clear selection</button>
          </p>
          <button v-else type="button" class="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800"
            @click="openSongPicker(item.editorId)">Choose a song</button>
          <PlannerSongReasons v-if="item.songId" :key="item.songId" :song-id="item.songId" />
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

        <input v-else :id="'plan-title-' + item.editorId" v-model="item.title" :aria-label="item.itemType === 'sermon' ? 'Sermon title' : 'Item title'" class="app-field" :placeholder="item.itemType === 'sermon' ? 'Sermon title' : 'Title'" />
        <label v-if="fullEditor && isReading(item)" class="block text-sm font-medium text-slate-700">
          Reading type
          <select class="app-field mt-1" :value="item.itemType" @change="changeReadingType(item, $event)">
            <option value="reading">Reading</option>
            <option value="corporate_reading">Corporate Bible Reading</option>
          </select>
          <span class="mt-1 block text-xs font-normal text-slate-600">{{ item.itemType === 'corporate_reading' ? 'Use this for the dedicated reading that can be assigned from the Bible Readers roster.' : 'Use this for a service-led reading, such as the call to worship. It does not use the Bible Readers roster.' }}</span>
        </label>
        <input v-if="isReading(item) || item.itemType === 'sermon'" v-model="item.scriptureReference" :aria-label="item.itemType === 'sermon' ? 'Sermon passage' : 'Scripture reading passage'" class="app-field" placeholder="Passage, such as John 1:1-14" />
        <RouterLink v-if="hasAnyScope('sermons.view') && !isTemplate && item.itemType === 'sermon' && item.sermonId" class="inline-block text-sm font-semibold text-indigo-700"
          :to="{ name: 'sermon-detail', params: { id: item.sermonId } }">View full sermon</RouterLink>

        <div v-if="fullEditor && !rosterOwnedItem(item)" class="space-y-1">
          <label :for="'plan-group-' + item.editorId" class="block text-sm font-medium text-slate-700">Assigned group <span class="font-normal text-slate-500">(optional)</span></label>
          <select :id="'plan-group-' + item.editorId" class="app-field" :value="assignmentSelection(item)"
            :disabled="groupState === 'loading' || groupState === 'error'" @change="setAssignmentGroup(item, $event)">
            <option value="">{{ groupState === 'loading' ? 'Loading groups…' : item.itemType === 'song' ? (!isTemplate && worshipTeamName ? 'Use service team: ' + worshipTeamName : 'Use service worship team') : 'No group assigned' }}</option>
            <option v-if="item.itemType === 'song'" value="none">No group assigned</option>
            <option v-if="item.assignedGroupId && !groupOptions.some(group => group.id === item.assignedGroupId)" :value="item.assignedGroupId">
              {{ item.assignedGroupName || 'Current group' }}
            </option>
            <option v-for="group in groupOptions" :key="group.id" :value="group.id">{{ group.name }}</option>
          </select>
          <p v-if="groupState === 'error'" class="text-sm text-red-700">Couldn't load groups. <button type="button" class="underline" @click="loadAssignmentGroups">Retry</button></p>
        </div>
        <div v-if="rosterOwnedItem(item)" class="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <span class="font-medium">{{ item.itemType === 'song' ? (worshipTeamName || 'Worship team not rostered') : (item.personDisplayName || 'Not rostered') }}</span>
          <span class="ml-2 text-xs text-slate-500">Managed in the ministry roster</span>
          <label v-if="fullEditor && item.itemType === 'corporate_reading' && !item.rosterAssignmentId && rosterChoices(item).length > 0" class="mt-2 block">
            Link this reading to an existing roster assignment
            <select class="app-field mt-1" value="" @change="pickRosterReader(item, $event)">
              <option value="">Choose a rostered reader</option>
              <option v-for="duty in rosterChoices(item)" :key="duty.id" :value="duty.id">{{ duty.personName }} · {{ duty.label }}</option>
            </select>
          </label>
        </div>
        <div v-else-if="fullEditor" class="space-y-2">
          <label v-if="!isTemplate && item.itemType === 'corporate_reading' && plan?.occurrence.status !== 'cancelled' && !item.personId && !item.personName && !item.assignedGroupId && rosterChoices(item).length" class="block text-sm text-slate-700">
            Use a rostered reader
            <select class="app-field mt-1" value="" @change="pickRosterReader(item, $event)">
              <option value="">Choose a reader</option>
              <option v-for="duty in rosterChoices(item)" :key="duty.id" :value="duty.id">{{ duty.personName }} · {{ duty.label }}</option>
            </select>
          </label>
          <p v-if="item.personId || (!isTemplate && isReading(item) && item.personName && item.personDisplayName)" class="text-sm text-gray-800">
            {{ item.personDisplayName || item.personName }} <span v-if="item.rosterAssignmentId" class="text-xs text-sky-800">· From ministry roster</span>
            <button v-if="!isTemplate && isReading(item)" type="button" class="ml-2 font-semibold text-sky-800" :disabled="saving"
              :aria-expanded="changingReader === item.editorId" @click="changingReader === item.editorId ? closeReaderPicker() : openReaderPicker(item)">
              {{ changingReader === item.editorId ? 'Cancel reader change' : 'Change reader' }}
            </button>
            <button v-else-if="item.personId" type="button" class="ml-2 text-sky-700" @click="clearPerson(index)">Change</button>
          </p>
          <div v-if="changingReader === item.editorId" class="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
            <section v-if="canChangeRosterReader(item)" class="space-y-2" aria-label="Change ministry roster">
              <label :for="'ministry-reader-' + item.editorId" class="block text-sm font-semibold text-slate-900">Change rostered reader</label>
              <p class="text-xs text-slate-600">Choose a ministry member to update both the roster and this service plan.</p>
              <p v-if="readersLoading" role="status" class="text-sm text-slate-600">Loading ministry readers…</p>
              <div v-else-if="readerOptions.length" class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <select :id="'ministry-reader-' + item.editorId" v-model="proposedReader" class="app-field min-w-0" :disabled="saving">
                  <option value="">Select reader</option>
                  <option v-for="person in readerOptions" :key="person.id" :value="person.id" :disabled="person.id === item.personId">{{ person.name }}{{ person.id === item.personId ? ' (current)' : '' }}</option>
                </select>
                <button type="button" class="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="!proposedReader || saving"
                  @click="replaceRosterReader(item)">Update roster</button>
              </div>
              <p v-else-if="!readerError" class="text-sm text-slate-600">No active ministry readers are available.</p>
            </section>
            <p v-if="readerError" role="alert" class="text-sm text-red-700">{{ readerError }}</p>
            <section :class="canChangeRosterReader(item) ? 'border-t border-slate-200 pt-3' : ''" class="space-y-2" aria-label="Assign a substitute">
              <p class="text-sm font-semibold text-slate-900">Assign someone else for this service</p>
              <p class="text-xs text-slate-600">This changes the plan only. The ministry roster stays as it is.</p>
              <input v-model="personQuery[item.editorId]" aria-label="Find a substitute reader" class="app-field" placeholder="Search people by name" :disabled="saving" @input="searchPeople(item.editorId)" />
              <ul v-if="personResults[item.editorId]?.length" class="rounded-md border border-slate-200 bg-white">
                <li v-for="person in personResults[item.editorId]" :key="person.id">
                  <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" :disabled="saving" @click="choosePerson(index, person)">
                    <PersonAvatar :person="person" />
                    <span>{{ person.preferredName || person.firstName }} {{ person.lastName }}</span>
                  </button>
                </li>
              </ul>
              <div class="flex flex-wrap gap-2">
                <input v-model="guestReader" type="text" aria-label="Guest reader name" class="app-field min-w-0 flex-1" placeholder="Or enter a guest name" :disabled="saving"
                  @keydown.enter.prevent="useGuestReader(item)" />
                <button type="button" class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50" :disabled="!guestReader.trim() || saving"
                  @click="useGuestReader(item)">Use guest</button>
              </div>
            </section>
          </div>
          <template v-else-if="!item.personId && !(!isTemplate && isReading(item) && item.personName && item.personDisplayName)">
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
          <label v-if="!item.duringItemKey" class="text-sm text-gray-700">
            Minutes
            <input v-model.number="item.durationMinutes" class="app-field mt-1" type="number" min="0" max="600" />
          </label>
          <label class="text-sm text-gray-700">
            Notes
            <textarea v-model="item.notes" class="app-field mt-1" rows="2" />
          </label>
        </div>
        <label class="block text-sm font-medium text-slate-700">
          Leader cue <span class="font-normal text-slate-500">(optional)</span>
          <textarea v-model="item.leaderCue" maxlength="300" rows="2" class="app-field mt-1" placeholder="e.g. Leave a moment of silence before the reading" />
          <span class="mt-1 block text-xs font-normal text-slate-600">A reminder to read just before this item. Shown in Sunday view and on the printed plan.</span>
        </label>
          <div class="flex items-center justify-between gap-3 pt-1">
            <button v-if="canRemoveItem(item)" type="button" class="app-danger-btn" :disabled="saving" @click="requestRemoveItem(item)">Remove item</button>
            <button type="button" class="app-link-btn" @click="openId = null">Done editing</button>
          </div>
          </div>
        </article>
        <div v-if="index < items.length - 1" aria-hidden="true" class="h-px bg-slate-100"
          @dragover="dragOver($event, gapTarget(index + 1))" @dragleave="leaveGap" @drop="dropOn($event, gapTarget(index + 1))" />
        </template>
      </div>
      <ServiceHandover v-if="fullEditor && plan && !isTemplate && plan.occurrence.status !== 'cancelled'"
        :key="seriesId + ':' + date" :series-id="seriesId" :date="date" />
      <SongBookletDownloads v-if="canDownloadBooklets && plan && !isTemplate && plan.occurrence.status !== 'cancelled'"
        :key="seriesId + ':' + date" :title="plan.occurrence.title + ' ' + plan.occurrence.date"
        collapsible default-open :load-request="loadBookletRequest" :disabled="saving || (status === 'final' && hasUnsavedPlan)" />
      <div v-if="canEditPlan" class="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-md">
        <p class="mr-auto text-sm font-medium text-slate-600">{{ namedTemplate ? 'Template library' : template ? 'Series template' : status === 'final' ? 'Final plan' : 'Draft plan' }}</p>
        <Button v-if="isTemplate" :show-loader="saving" @click="save()">Save template</Button>
        <template v-else>
          <span v-if="status === 'draft'" role="status" class="text-sm" :class="autosaveError ? 'text-red-700' : 'text-slate-600'">
            {{ autosaveError || (autosaving ? 'Saving draft…' : hasUnsavedPlan ? 'Unsaved changes' : autosaveConfirmed ? 'Draft saved' : 'Changes autosave') }}
          </span>
          <button v-if="status === 'draft' && autosaveError && hasUnsavedPlan" type="button" class="app-link-btn" @click="saveDraftInBackground">Retry save</button>
          <button v-if="status === 'final' && plan?.canFinalise" type="button" class="app-link-btn" @click="save('draft')">Save as draft</button>
          <Button v-if="plan?.canFinalise" :show-loader="saving" @click="save('final')">{{ status === 'final' ? 'Save final plan' : 'Mark final' }}</Button>
        </template>
      </div>
      </fieldset>
    </div>
  </div>

  <ServiceSundayView v-if="plan && !isTemplate && plan.occurrence.status !== 'cancelled'" ref="sundayView" :key="seriesId + ':' + date"
    :title="heading" :date-label="dayjs(plan.occurrence.date).format('dddd D MMMM YYYY')"
    :items="items.map(item => ({ ...item, assignedGroupName: effectiveGroupName(item) }))" :starts="items.map((_, index) => plannedStart(index))" />
  <ServicePlanPrint v-if="!loading && !loadFailed && (plan || isTemplate)"
    :title="namedTemplate ? templateName.trim() || heading : heading" :occurrence="plan?.occurrence" :is-template="isTemplate" :service-leader="plan?.leaderReview ? plan.finalLeaderName ?? undefined : serviceLeader?.name"
    :service-theme="serviceTheme" :status="status" :unsaved="hasUnsavedPlan" :items="items.map(item => ({ ...item, assignedGroupName: effectiveGroupName(item) }))"
    :starts="items.map((_, index) => plannedStart(index))" />
</template>

<style scoped>
fieldset :focus {
  scroll-margin-bottom: 7rem;
}

.plan-row-action {
  display: inline-flex;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  color: var(--color-slate-600);
}

.plan-row-action:enabled:hover,
.plan-row-action[aria-expanded='true'] {
  background: var(--color-slate-100);
  color: var(--color-slate-900);
}

.plan-row-action:focus-visible {
  outline: 2px solid var(--color-indigo-600);
  outline-offset: 1px;
}

.plan-row-action:disabled {
  opacity: 0.3;
}


[data-drop-position]::after {
  position: absolute;
  z-index: 1;
  inset-inline: 0.5rem;
  height: 3px;
  border-radius: 9999px;
  background-color: var(--color-indigo-500, #6366f1);
  pointer-events: none;
  content: '';
}

[data-drop-position='before']::after {
  top: 0;
}

[data-drop-position='after']::after {
  bottom: 0;
}
</style>
