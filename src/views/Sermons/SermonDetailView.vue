<script setup lang="ts">
import { language, tr } from '@/i18n'
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import { hasPermission } from '@/accessSession'
import dayjs from 'dayjs'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { AxiosInstance } from 'axios'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { sermonsApi, sermonError, type Sermon, type SermonDraft, type SermonServiceOption, type SermonNotes, type SermonSeries } from '@/api/sermons'
import { eventsApi, type Occurrence } from '@/api/events'
import { formatTime, planRoute } from '@/utils/events'
import { httpsUrl, inviteCaption, sermonAdvert, serviceWhen } from './sermonAdvert'

type Person = { id: number; firstName?: string; lastName?: string; preferredName?: string }
const route = useRoute(), router = useRouter()
const axios = inject<AxiosInstance>('axios')!
const record = ref<Sermon | null>(null)
const empty = (): SermonDraft => ({ title: '', passage: '', preacherId: null, preacherName: '', seriesId: null, serviceNotes: '', summary: '', youtubeUrl: '' })
const draft = ref<SermonDraft>(empty())
const baseline = ref('')
const series = ref<SermonSeries[]>([])
const busy = ref(false), loading = ref(true), loadError = ref(''), error = ref(''), notice = ref('')
const clergySearch = ref(''), people = ref<Person[]>([]), peopleError = ref(false)
const services = ref<Occurrence[]>([]), serviceChoice = ref(''), showLinker = ref(false)
const linkMonth = ref(dayjs().format('YYYY-MM'))
const imageUrl = ref(''), churchName = ref(''), publicServiceLink = ref('')
const privateNotes = ref<SermonNotes>({}), privateBaseline = ref(''), privateOpen = ref(false)
const serviceDate = ref('')
const createChoices = ref<SermonServiceOption[]>([])
const createChoice = ref('')
const loadingChoices = ref(false)
const choiceError = ref('')
const autoPreacherId = ref<number | null>(null)
const serviceKey = (service: SermonServiceOption) => `${service.seriesId}:${service.originalDate}`
const newService = computed(() => createChoices.value.find(service => serviceKey(service) === createChoice.value))
const id = computed(() => Number(route.params.id) || null)
const mayEditDetails = computed(() => !id.value || record.value?.canEdit === true)
const mayEditNotes = computed(() => record.value?.canViewPrivate && record.value?.canEditPrivate)
const dirty = computed(() => !!baseline.value && baseline.value !== JSON.stringify(draft.value))
const privateDirty = computed(() => !!privateBaseline.value && privateBaseline.value !== JSON.stringify(privateNotes.value))
const caption = computed(() => record.value ? inviteCaption(record.value, churchName.value, publicServiceLink.value) : '')
const recordingCaption = computed(() => [
  record.value?.title, record.value?.passage, record.value?.preacherName, record.value?.youtubeUrl,
].filter(Boolean).join('\n'))
let loadSequence = 0
let permitNextRoute = false
function clearImage() { if (imageUrl.value) URL.revokeObjectURL(imageUrl.value); imageUrl.value = '' }

function resetDraft(sermon: Sermon | null) {
  draft.value = sermon ? {
    title: sermon.title ?? '', passage: sermon.passage ?? '', preacherId: sermon.preacherId ?? null,
    preacherName: sermon.preacherName ?? '', seriesId: sermon.seriesId ?? null, serviceNotes: sermon.serviceNotes ?? '',
    summary: sermon.summary ?? '', youtubeUrl: sermon.youtubeUrl ?? '', revision: sermon.revision,
  } : empty()
  baseline.value = JSON.stringify(draft.value)
}
async function loadImage(item: Sermon) {
  clearImage()
  if (!item.hasImage) return
  const blob = await sermonsApi.image(item.id)
  if (item.id === record.value?.id) imageUrl.value = URL.createObjectURL(blob)
}
async function load() {
  const seq = ++loadSequence
  const selected = id.value
  loading.value = true; loadError.value = ''; error.value = ''; notice.value = ''
  showLinker.value = false; serviceChoice.value = ''; publicServiceLink.value = ''
  serviceDate.value = ''; createChoice.value = ''; createChoices.value = []; autoPreacherId.value = null
  privateOpen.value = false; privateNotes.value = {}; privateBaseline.value = ''; record.value = null
  clergySearch.value = ''; clearImage(); resetDraft(null)
  try {
    const existing = selected ? await sermonsApi.get(selected) : null
    if (seq !== loadSequence) return
    record.value = existing
    resetDraft(existing)
    if (!mayEditDetails.value && !mayEditNotes.value) {
      loadError.value = tr('You don’t have permission to edit this sermon.')
      return
    }
    if (!mayEditDetails.value) return
    const [groups, settings] = await Promise.all([sermonsApi.series(), sermonsApi.sharingDefaults()])
    if (seq !== loadSequence) return
    series.value = groups; churchName.value = settings.churchName ?? ''
    if (existing?.hasImage) void loadImage(existing).catch(() => {
      if (seq === loadSequence) error.value = tr('Could not load the sermon image.')
    })
  } catch (e) { if (seq === loadSequence) loadError.value = sermonError(e, 'Could not load the sermon.') }
  finally { if (seq === loadSequence) loading.value = false }
}
watch(id, load, { immediate: true })
onBeforeUnmount(() => { ++loadSequence; clearImage() })
function guard() { return permitNextRoute || (!busy.value && ((!dirty.value && !privateDirty.value) || window.confirm(tr('Discard unsaved changes to this sermon?')))) }
onBeforeRouteLeave(guard)
onBeforeRouteUpdate(guard)

watch(clergySearch, (value, _, onCleanup) => {
  people.value = []; peopleError.value = false
  const term = value.trim()
  if (term.length < 2) return
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const { data } = await axios.get<{ items: Person[] } | Person[]>('/people', { params: { full_name: term, page: 1, page_size: 6 }, signal: controller.signal })
      if (!controller.signal.aborted) people.value = Array.isArray(data) ? data : data.items ?? []
    } catch { if (!controller.signal.aborted) peopleError.value = true }
  }, 250)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
})
const personLabel = (p: Person) => [p.preferredName || p.firstName, p.lastName].filter(Boolean).join(' ')
const rostered = computed(() => record.value?.rosteredPreacher ?? newService.value?.rosteredPreacher)
const preacherMismatch = computed(() => Boolean(rostered.value &&
  (draft.value.preacherId || draft.value.preacherName?.trim()) && draft.value.preacherId !== rostered.value.personId))
function removeAutoPreacher() {
  if (autoPreacherId.value && draft.value.preacherId === autoPreacherId.value) {
    draft.value.preacherId = null
    draft.value.preacherName = ''
  }
  autoPreacherId.value = null
}
function useRosteredPreacher() {
  if (!rostered.value) return
  draft.value.preacherId = rostered.value.personId
  draft.value.preacherName = rostered.value.name
  autoPreacherId.value = id.value ? null : rostered.value.personId
  clergySearch.value = ''
}
watch(serviceDate, async (day, _, onCleanup) => {
  createChoices.value = []; createChoice.value = ''; choiceError.value = ''; loadingChoices.value = false
  if (!day || id.value) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  loadingChoices.value = true
  try {
    const choices = await sermonsApi.serviceOptions(day, controller.signal)
    if (controller.signal.aborted) return
    createChoices.value = choices
    if (choices.length === 1) createChoice.value = serviceKey(choices[0])
  } catch (error) {
    if (!controller.signal.aborted) choiceError.value = sermonError(error, 'Could not load services for that date.')
  } finally {
    if (!controller.signal.aborted) loadingChoices.value = false
  }
})
watch(newService, selection => {
  if (id.value) return
  removeAutoPreacher()
  if (selection?.rosteredPreacher && !draft.value.preacherId && !draft.value.preacherName?.trim()) useRosteredPreacher()
})
function choosePerson(person: Person) {
  autoPreacherId.value = null
  draft.value.preacherId = person.id; draft.value.preacherName = personLabel(person); clergySearch.value = ''
}
async function perform(work: () => Promise<void>, fallback: string) {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try { await work() } catch (e) { error.value = sermonError(e, fallback) }
  finally { busy.value = false }
}
async function save() {
  if (!mayEditDetails.value || !draft.value.title.trim() || loadingChoices.value || (createChoices.value.length > 0 && !newService.value)) return
  await perform(async () => {
    const service = !id.value && newService.value ? { seriesId: newService.value.seriesId, originalDate: newService.value.originalDate } : undefined
    const useLatest = Boolean(service && autoPreacherId.value && draft.value.preacherId === autoPreacherId.value)
    const data = { ...draft.value, service, preacherId: useLatest ? null : draft.value.preacherId,
      preacherName: draft.value.preacherId ? null : draft.value.preacherName }
    const saved = await sermonsApi.save(id.value, data)
    record.value = saved
    resetDraft(saved)
    if (!privateDirty.value) {
      permitNextRoute = true
      try { await router.replace({ name: 'sermon-detail', params: { id: saved.id } }) }
      finally { permitNextRoute = false }
    }
    notice.value = tr('Sermon saved.')
  }, 'Could not save the sermon.')
}
async function lookupServices() {
  if (!linkMonth.value) return
  await perform(async () => {
    showLinker.value = true; serviceChoice.value = ''
    const month = dayjs(linkMonth.value + '-01')
    services.value = await eventsApi.occurrences({ start: month.startOf('month').format('YYYY-MM-DD'), end: month.endOf('month').format('YYYY-MM-DD'), servicesOnly: true, includeCancelled: false })
  }, 'Could not load services for that month.')
}
async function link() {
  const current = record.value, selection = services.value.find(s => s.key === serviceChoice.value)
  if (!current || !selection) return
  await perform(async () => { record.value = await sermonsApi.link(current.id, selection.seriesId, selection.originalDate); resetDraft(record.value); showLinker.value = false; notice.value = tr('Service linked.') }, 'Could not link this service.')
}
async function unlink() {
  const current = record.value
  if (!current || !window.confirm(tr('Unlink this service? The sermon stays in the library and the service’s sermon slot is cleared.'))) return
  await perform(async () => { record.value = await sermonsApi.unlink(current.id); resetDraft(record.value); privateOpen.value = false; privateNotes.value = {}; privateBaseline.value = ''; notice.value = tr('Service unlinked.') }, 'Could not unlink this service.')
}
async function imageChanged(event: Event) {
  const input = event.target as HTMLInputElement, file = input.files?.[0], item = record.value
  input.value = ''
  if (!file || !item) return
  await perform(async () => {
    record.value = await sermonsApi.saveImage(item.id, file)
    await loadImage(record.value); notice.value = tr('Image saved.')
  }, 'Could not upload the image.')
}
async function removeImage() {
  const item = record.value
  if (item) await perform(async () => { record.value = await sermonsApi.removeImage(item.id); clearImage(); notice.value = tr('Image removed.') }, 'Could not remove the image.')
}
async function showPrivate() {
  const item = record.value
  if (!item) return
  await perform(async () => {
    privateNotes.value = await sermonsApi.notes(item.id); privateBaseline.value = JSON.stringify(privateNotes.value); privateOpen.value = true
  }, 'Could not open the preaching notes.')
}
async function savePrivate() {
  const item = record.value
  if (!item) return
  await perform(async () => {
    privateNotes.value = await sermonsApi.saveNotes(item.id, privateNotes.value)
    privateBaseline.value = JSON.stringify(privateNotes.value); notice.value = tr('Private notes saved.')
  }, 'Could not save the preaching notes.')
}
async function markReady(ready: boolean) {
  const item = record.value
  if (item) await perform(async () => { record.value = await sermonsApi.shareStatus(item.id, ready); notice.value = ready ? tr('Ready to share. Nothing has been posted.') : tr('Moved back to draft.') }, 'Could not change the sharing status.')
}
async function copy(text: string) {
  await perform(async () => { await navigator.clipboard.writeText(text); notice.value = tr('Caption copied.') }, 'Could not copy automatically. Select and copy the caption below.')
}
async function exportAdvert(share: boolean) {
  const item = record.value
  if (!item || !item.shareReady) return
  await perform(async () => {
    if (item.hasImage && !imageUrl.value) await loadImage(item)
    const blob = await sermonAdvert(item, churchName.value, imageUrl.value)
    const file = new File([blob], 'sermon-invitation.png', { type: 'image/png' })
    // The image is prepared first. The second click keeps the browser share gesture valid.
    if (share && navigator.canShare?.({ files: [file] })) {
      preparedShare.value = file
      notice.value = tr('Image ready. Select Open share sheet to choose an app.')
    } else {
      const url = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = file.name; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      notice.value = tr('Image downloaded.')
    }
  }, 'Could not create the invitation image.')
}
const preparedShare = ref<File | null>(null)
watch([record, imageUrl, publicServiceLink], () => { preparedShare.value = null })
async function openShare() {
  const file = preparedShare.value
  if (!file) return
  try { await navigator.share({ files: [file], text: caption.value, title: record.value?.title ?? 'Sermon invitation' }) }
  catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) error.value = tr('Sharing was unavailable. Download the image and copy the caption instead.') }
}
</script>

<template>
  <div class="app-page">
    <header class="app-page-header"><div><RouterLink class="text-sm text-indigo-700"
      :to="id ? { name: 'sermon-detail', params: { id } } : { name: 'sermons' }">{{ id ? tr('← View sermon') : tr('← Sermons') }}</RouterLink>
      <h1 class="mt-1">{{ id ? (mayEditDetails ? tr('Edit sermon') : tr('Edit private notes')) : tr('New sermon') }}</h1>
      <p v-if="record?.title" class="mt-1 text-sm text-slate-600">{{ record.title }}</p></div></header>
    <div class="app-page-section mx-auto max-w-6xl space-y-4 pb-10">
      <LoadingIndicator v-if="loading" :label="tr('Loading sermon…')" />
      <p v-else-if="loadError" class="rounded-lg bg-rose-50 p-4 text-rose-800" role="alert">{{ loadError }}</p>
      <template v-else>
        <p v-if="error" class="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{{ error }}</p>
        <p v-if="notice" class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{{ notice }}</p>
        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
          <div class="space-y-4">
            <form v-if="mayEditDetails" class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" @submit.prevent="save">
              <h2 class="text-lg font-bold">{{ tr('Sermon details') }}</h2>
              <fieldset :disabled="busy" class="space-y-3">
                <label class="block text-sm font-medium">{{ tr('Sermon title') }}<input v-model="draft.title" class="app-field mt-1" maxlength="240" required /></label>
                <label class="block text-sm font-medium">{{ tr('Scripture passage') }}<input v-model="draft.passage" class="app-field mt-1" maxlength="240" :placeholder="tr('e.g. Romans 8:1–4')" /></label>
                <div v-if="!id && hasPermission('sermons.edit') && hasPermission('services.edit')" class="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div class="block text-sm font-medium">
                    <label for="sermon-service-date">{{ tr('Service date (optional)') }}</label>
                    <DatePickerField id="sermon-service-date" v-model="serviceDate" wrapper-class="mt-1" />
                  </div>
                  <p v-if="!serviceDate" class="mt-1 text-xs text-slate-600">{{ tr('Choose a date to link this sermon to a service and pick up the rostered preacher.') }}</p>
                  <p v-if="loadingChoices" class="mt-2 text-xs text-slate-600" role="status">{{ tr('Looking up services…') }}</p>
                  <p v-else-if="choiceError" class="mt-2 text-xs text-rose-700" role="alert">{{ choiceError }}</p>
                  <label v-else-if="createChoices.length" class="mt-2 block text-sm font-medium">{{ tr('Link to service') }}
                    <select v-model="createChoice" class="app-field mt-1">
                      <option value="">{{ tr('Choose a service') }}</option>
                      <option v-for="service in createChoices" :key="serviceKey(service)" :value="serviceKey(service)">{{ service.title }} · {{ formatTime(service.startTime) }}</option>
                    </select>
                  </label>
                  <p v-else-if="serviceDate" class="mt-2 text-xs text-slate-600">{{ tr('No services are available to link on this date. You can still save a standalone sermon.') }}</p>
                </div>
                <div v-if="rostered" class="space-y-1 rounded-lg border p-3 text-sm"
                  :class="preacherMismatch ? 'border-orange-200 bg-orange-50 text-orange-950' : 'border-sky-200 bg-sky-50 text-sky-900'">
                  <p class="font-semibold">{{ tr('Rostered preacher:') }} {{ rostered.name }}</p>
                  <p v-if="preacherMismatch">{{ tr('The sermon has a different preacher. Saving the sermon won’t change the roster; that happens when the linked service plan is saved as final.') }}</p>
                  <button v-if="(!id || record?.canManageLink) && draft.preacherId !== rostered.personId" type="button" class="app-link-btn" @click="useRosteredPreacher">{{ tr('Use rostered preacher') }}</button>
                </div>
                <div class="space-y-2">
                  <p v-if="draft.preacherId" class="text-sm font-semibold">{{ tr('Preacher:') }} {{ draft.preacherName }}
                    <button class="ml-2 text-indigo-700" type="button" @click="autoPreacherId = null; draft.preacherId = null; draft.preacherName = ''">{{ tr('Change') }}</button></p>
                  <template v-else>
                    <label class="block text-sm font-medium">{{ tr('Find a preacher') }}<input v-model="clergySearch" class="app-field mt-1" type="search" :placeholder="tr('Search the people directory')" /></label>
                    <ul v-if="people.length" class="divide-y rounded-md border border-slate-200"><li v-for="person in people" :key="person.id">
                      <button type="button" class="block w-full px-3 py-2 text-left text-sm hover:bg-indigo-50" @click="choosePerson(person)">{{ personLabel(person) }}</button></li></ul>
                    <p v-if="peopleError" class="text-sm text-rose-700">{{ tr('Could not search the people directory.') }}</p>
                    <label class="block text-sm font-medium">{{ tr('Or enter a guest preacher') }}<input v-model="draft.preacherName" class="app-field mt-1" maxlength="200" /></label>
                  </template>
                </div>
                <label class="block text-sm font-medium">{{ tr('Sermon series') }}<select v-model="draft.seriesId" class="app-field mt-1"><option :value="null">{{ tr('Standalone sermon') }}</option><option v-for="group in series" :key="group.id" :value="group.id">{{ group.name }}</option></select></label>
                <label class="block text-sm font-medium">{{ tr('YouTube recording') }}<input v-model="draft.youtubeUrl" class="app-field mt-1" type="url" maxlength="500" placeholder="https://www.youtube.com/watch?v=…" /></label>
                <label class="block text-sm font-medium">{{ tr('Public-facing summary') }}<textarea v-model="draft.summary" class="app-field mt-1" rows="3" maxlength="5000" /><span class="text-xs text-slate-600">{{ tr('For future sharing; saving does not publish it.') }}</span></label>
                <label class="block text-sm font-medium">{{ tr('Service-team notes') }}<textarea v-model="draft.serviceNotes" class="app-field mt-1" rows="3" maxlength="12000" /><span class="text-xs text-slate-600">{{ tr('Also shown on the linked service plan.') }}</span></label>
                <button type="submit" class="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="!draft.title.trim() || loadingChoices || (createChoices.length > 0 && !newService)">{{ tr('Save sermon') }}</button>
              </fieldset>
            </form>
            <section v-if="record?.canViewPrivate" class="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 class="text-lg font-bold">{{ tr('Private preaching notes') }}</h2>
              <p class="text-sm text-slate-600">{{ tr('Only people with permission to view private notes can open them. They are not included in adverts or service printouts.') }}</p>
              <button v-if="!privateOpen" class="app-link-btn" type="button" :disabled="busy" @click="showPrivate">{{ tr('Open private notes') }}</button>
              <form v-else class="space-y-2" @submit.prevent="savePrivate">
                <label class="block text-sm font-medium">{{ tr('Outline') }}<textarea v-model="privateNotes.outline" class="app-field mt-1" rows="4" maxlength="50000" :readonly="!record.canEditPrivate" /></label>
                <label class="block text-sm font-medium">{{ tr('Manuscript') }}<textarea v-model="privateNotes.manuscript" class="app-field mt-1" rows="8" maxlength="200000" :readonly="!record.canEditPrivate" /></label>
                <button v-if="record.canEditPrivate" class="app-link-btn" :disabled="busy || !privateDirty">{{ tr('Save private notes') }}</button>
              </form>
            </section>
          </div>
          <div v-if="record && mayEditDetails" class="space-y-4">
            <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 class="text-lg font-bold">{{ tr('Service plan') }}</h2>
              <template v-if="record.service">
                <p><RouterLink class="font-semibold text-indigo-800" :to="planRoute(record.service)">{{ record.service.title }}</RouterLink></p>
                <p class="text-sm text-slate-600">{{ dayjs(record.service.date).locale(language).format('D MMM YYYY') }} · {{ formatTime(record.service.startTime) }}<template v-if="record.service.cancelled"> {{ tr('· Cancelled') }}</template></p>
                <button v-if="record.canManageLink" type="button" class="app-link-btn" :disabled="busy || dirty" @click="unlink">{{ tr('Unlink service') }}</button>
              </template>
              <template v-else>
                <p class="text-sm text-slate-600">{{ tr('Not linked to a service. You can link this sermon to one service plan.') }}</p>
                <button v-if="record.canManageLink && !showLinker" type="button" class="app-link-btn" :disabled="busy || dirty" @click="lookupServices">{{ tr('Find a service to link') }}</button>
                <div v-if="showLinker" class="space-y-2">
                  <label class="block text-sm">{{ tr('Service month') }}<input v-model="linkMonth" class="app-field mt-1" type="month" @change="lookupServices" /></label>
                  <label class="block text-sm">{{ tr('Service') }}<select v-model="serviceChoice" class="app-field mt-1"><option value="">{{ tr('Choose a service') }}</option>
                    <option v-for="service in services" :key="service.key" :value="service.key">{{ dayjs(service.date).locale(language).format('D MMM YYYY') }} · {{ service.title }} · {{ formatTime(service.startTime) }}</option></select></label>
                  <button type="button" class="app-link-btn" :disabled="busy || dirty || !serviceChoice" @click="link">{{ tr('Link service') }}</button>
                </div>
              </template>
            </section>
            <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 class="text-lg font-bold">{{ tr('Invite people') }}</h2>
              <img v-if="imageUrl" :src="imageUrl" :alt="tr('Sermon artwork')" class="max-h-56 w-full rounded-lg bg-slate-100 object-contain" />
              <template v-if="record.canManageLink">
                <label class="block text-sm font-medium">{{ tr('Sermon image') }}<input class="mt-1 block w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" :disabled="busy" @change="imageChanged" /></label>
                <button v-if="record.hasImage" type="button" class="text-sm text-rose-700" :disabled="busy" @click="removeImage">{{ tr('Remove image') }}</button>
              </template>
              <p v-if="record.service?.cancelled" class="text-sm text-rose-800">{{ tr('This service was cancelled. Invitation sharing is unavailable.') }}</p>
              <template v-else>
                <p class="text-sm text-slate-600">{{ tr('Share an advert, not a link to this private Flocki record. Nothing posts automatically.') }}</p>
                <p v-if="!record.service || !serviceWhen(record)" class="text-xs text-slate-600">{{ tr('No service time is attached. Link a service to include its date and time.') }}</p>
                <button v-if="record.canManageLink" type="button" class="app-link-btn" :disabled="busy || dirty" @click="markReady(!record.shareReady)">{{ record.shareReady ? tr('Move back to draft') : tr('Mark ready to share') }}</button>
                <template v-if="record.shareReady">
                  <label class="block text-sm font-medium">{{ tr('Public service link (optional)') }}<input v-model="publicServiceLink" class="app-field mt-1" type="url" placeholder="https://…" /></label>
                  <p v-if="publicServiceLink && !httpsUrl(publicServiceLink)" class="text-xs text-rose-700">{{ tr('Enter an HTTPS link to include it in the caption.') }}</p>
                  <label class="block text-sm font-medium">{{ tr('Invitation caption') }}<textarea :value="caption" class="app-field mt-1" rows="6" readonly /></label>
                  <div class="flex flex-wrap gap-2"><button type="button" class="app-link-btn" :disabled="busy || dirty" @click="copy(caption)">{{ tr('Copy caption') }}</button>
                    <button type="button" class="app-link-btn" :disabled="busy || dirty" @click="exportAdvert(false)">{{ tr('Download advert image') }}</button>
                    <button type="button" class="app-link-btn" :disabled="busy || dirty" @click="exportAdvert(true)">{{ tr('Prepare mobile share') }}</button>
                    <button v-if="preparedShare" type="button" class="app-link-btn" :disabled="busy || dirty" @click="openShare">{{ tr('Open share sheet') }}</button>
                    <a class="app-link-btn" href="https://www.facebook.com/" target="_blank" rel="noopener noreferrer">{{ tr('Open Facebook') }}</a></div>
                </template>
              </template>
            </section>
            <section v-if="record.youtubeUrl" class="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 class="text-lg font-bold">{{ tr('Share the recording') }}</h2>
              <p class="text-sm text-slate-600">{{ tr('This uses the YouTube link, not the private Flocki page.') }}</p>
              <a class="app-link-btn mr-2" :href="record.youtubeUrl" target="_blank" rel="noopener noreferrer">{{ tr('Watch on YouTube') }}</a>
              <button v-if="record.shareReady" type="button" class="app-link-btn" :disabled="busy || dirty" @click="copy(recordingCaption)">{{ tr('Copy recording caption') }}</button>
            </section>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
