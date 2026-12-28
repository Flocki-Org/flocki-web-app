<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import CachedImage from '@/components/CachedImage.vue'
import {
  buildMergeConfirm,
  chosenValue,
  fieldLabel,
  formatMergeValue,
  initialChoices,
  isBlank,
  listsReady,
  parseMergePreview,
  personName,
  sideForPerson,
  unresolvedConflicts,
  valueForPerson,
  type FieldRow,
  type MergeCandidate,
  type MergeChoices,
  type MergePreview,
  type Side,
} from '@/components/people/peopleMerge'

const props = defineProps<{ show: boolean; people: MergeCandidate[] }>()
const emit = defineEmits<{ close: []; merged: [personId: number] }>()
const axios = inject<AxiosInstance>('axios')
const survivorId = ref<number | null>(null)
const preview = ref<MergePreview | null>(null)
const choices = ref<MergeChoices | null>(null)
const confirmed = ref(false)
const reviewing = ref(false)
const merging = ref(false)
const error = ref('')
let requestVersion = 0

const leftCandidate = computed(() => props.people[0] || null)
const rightCandidate = computed(() => props.people[1] || null)
const survivor = computed(() => props.people.find((person) => person.id === Number(survivorId.value)) || null)
const archived = computed(() => props.people.find((person) => person.id !== Number(survivorId.value)) || null)
const conflictsLeft = computed(() => preview.value && choices.value ? unresolvedConflicts(preview.value, choices.value) : 0)
const canMerge = computed(() => Boolean(
  preview.value && choices.value && !preview.value.blockers.length && survivorId.value
  && conflictsLeft.value === 0 && listsReady(preview.value, choices.value) && confirmed.value && !merging.value,
))

function reset() {
  requestVersion++
  survivorId.value = null
  preview.value = null
  choices.value = null
  confirmed.value = false
  reviewing.value = false
  error.value = ''
}

function messageOf(err: unknown, fallback: string) {
  const problem = err as { response?: { data?: { detail?: unknown } } }
  const detail = problem.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}

async function loadPreview() {
  if (!axios || !survivor.value || !archived.value || merging.value) return
  const version = ++requestVersion
  reviewing.value = true
  error.value = ''
  preview.value = null
  choices.value = null
  confirmed.value = false
  try {
    const response = await axios.post('/people/merge/preview', {
      survivorId: survivor.value.id,
      archivedId: archived.value.id,
    })
    if (requestVersion !== version) return
    const parsed = parseMergePreview(response.data)
    if (!parsed) {
      error.value = tr('Could not review these profiles.')
      return
    }
    preview.value = parsed
    choices.value = initialChoices(parsed)
  } catch (err) {
    if (requestVersion === version) error.value = messageOf(err, 'Could not review these profiles.')
  } finally {
    if (requestVersion === version) reviewing.value = false
  }
}

watch(() => [props.show, props.people.map(({ id }) => id).join(',')], () => {
  reset()
}, { immediate: true })

watch(survivorId, (id) => {
  if (!props.show || id == null) return
  void loadPreview()
})

function pickField(row: FieldRow, personId: number, custom = false) {
  if (!choices.value || !preview.value || merging.value) return
  if (isBlank(valueForPerson(row, preview.value, personId))) return
  const side = sideForPerson(preview.value, personId)
  if (custom) choices.value.customFields[row.key] = side
  else choices.value.fields[row.key] = side
}

function pickSocial(key: string, id: number | null) {
  if (!choices.value || id == null || merging.value) return
  choices.value.socialLinks[key] = id
}

function togglePhoto(id: number, kept: boolean) {
  if (!choices.value || merging.value) return
  choices.value.photoIds = kept
    ? [...new Set([...choices.value.photoIds, id])]
    : choices.value.photoIds.filter((item) => item !== id)
}

function sideName(side: Side | null) {
  if (!preview.value || !side) return ''
  const id = side === 'survivor' ? preview.value.survivorId : preview.value.archivedId
  const person = props.people.find((item) => item.id === id)
  return person ? personName(person) : ''
}

async function submitMerge() {
  if (!axios || !preview.value || !choices.value || !survivorId.value || !canMerge.value) return
  merging.value = true
  error.value = ''
  try {
    await axios.post('/people/merge', buildMergeConfirm(preview.value, choices.value))
    emit('merged', Number(survivorId.value))
  } catch (err) {
    confirmed.value = false
    error.value = messageOf(err, 'Could not merge these profiles. Review the profiles before trying again.')
    if ((err as { response?: { status?: number } }).response?.status === 409) await loadPreview()
  } finally {
    merging.value = false
  }
}

function close() {
  if (!merging.value) emit('close')
}

function cellClass(selected: boolean, conflict: boolean, empty: boolean) {
  return [
    'min-h-11 w-full rounded-md border px-3 py-2 text-left text-sm break-words transition-colors',
    empty ? 'cursor-default border-transparent bg-transparent text-gray-400' : 'hover:border-sky-300 hover:bg-sky-50',
    selected ? 'border-sky-500 bg-sky-50 text-sky-950' : 'border-gray-200 bg-white text-gray-800',
    conflict && !selected ? 'border-amber-200 bg-amber-50' : '',
  ]
}

function selectedSide(row: FieldRow, custom = false): Side | undefined {
  if (!choices.value) return undefined
  return custom ? choices.value.customFields[row.key] : choices.value.fields[row.key]
}

function mergedFieldText(row: FieldRow, custom = false) {
  if (isBlank(row.survivor) && isBlank(row.archived)) return '—'
  const side = selectedSide(row, custom)
  if (!side) return 'Choose a value'
  return formatMergeValue(chosenValue(row, side), custom ? undefined : row.key) || '—'
}
</script>

<template>
  <Dialog :show="show" :title="tr('Review duplicate profiles')" size="xl" @close="close">
    <p class="text-sm text-gray-700">{{ tr('Choose which record survives, then click the value that should appear on the merged profile. Matching values and values from only one person fill in automatically.') }}</p>

    <fieldset class="mt-4 grid gap-2 sm:grid-cols-2" :disabled="merging || reviewing">
      <legend class="mb-1 text-sm font-semibold text-gray-900">{{ tr('Which record survives') }}</legend>
      <label v-for="candidate in people" :key="candidate.id"
             class="flex items-center gap-2 rounded-lg border p-3 text-sm"
             :class="Number(survivorId) === candidate.id ? 'border-sky-500 bg-sky-50' : 'border-gray-200'">
        <input v-model="survivorId" type="radio" name="surviving-profile" :value="candidate.id" class="shrink-0">
        <span class="min-w-0 break-words">{{ personName(candidate) }} <span class="text-gray-500">#{{ candidate.id }}</span></span>
      </label>
    </fieldset>
    <p v-if="survivor && archived" class="mt-2 text-sm text-gray-600">
      <strong>{{ personName(survivor) }}</strong> {{ tr('stays active.') }} <strong>{{ personName(archived) }}</strong> {{ tr('will be archived.') }}
    </p>
    <p v-else class="mt-2 text-sm text-gray-500">{{ tr('Choose which record survives. The other record will be archived.') }}</p>

    <p v-if="error" role="alert" class="mt-3 rounded bg-red-50 p-3 text-sm text-red-900">{{ error }}</p>
    <p v-if="reviewing" class="mt-4 text-sm text-gray-500">{{ tr('Loading comparison…') }}</p>
    <button v-if="error && survivorId && !preview && !reviewing" type="button" class="app-link-btn mt-3" @click="loadPreview">{{ tr('Try again') }}</button>

    <div v-if="preview" class="mt-4 space-y-4 text-sm" aria-live="polite">
      <div v-if="preview.blockers.length" class="rounded-lg bg-amber-50 p-3 text-amber-950">
        <p class="font-semibold">{{ tr('These profiles cannot be merged yet') }}</p>
        <ul class="mt-1 list-disc space-y-1 pl-5">
          <li v-for="problem in preview.blockers" :key="problem">{{ problem }}</li>
        </ul>
      </div>

      <template v-else-if="choices && leftCandidate && rightCandidate">
        <div class="overflow-x-auto rounded-lg border border-gray-200">
          <div class="grid min-w-[40rem] grid-cols-[8.5rem_1fr_1fr_1fr] gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            <span>{{ tr('Field') }}</span>
            <span>{{ personName(leftCandidate) }}</span>
            <span>{{ tr('Merged result') }}</span>
            <span>{{ personName(rightCandidate) }}</span>
          </div>
          <div v-for="row in preview.fields" :key="row.key" class="grid min-w-[40rem] grid-cols-[8.5rem_1fr_1fr_1fr] items-stretch gap-2 border-b border-gray-100 px-3 py-2 last:border-b-0">
            <div class="flex items-center font-medium text-gray-700">{{ row.label }}</div>
            <button type="button"
                    :class="cellClass(selectedSide(row) === sideForPerson(preview, leftCandidate.id), row.conflict, isBlank(valueForPerson(row, preview, leftCandidate.id)))"
                    :disabled="isBlank(valueForPerson(row, preview, leftCandidate.id)) || merging"
                    @click="pickField(row, leftCandidate.id)">
              {{ formatMergeValue(valueForPerson(row, preview, leftCandidate.id), row.key) || '—' }}
            </button>
            <div class="flex min-h-11 items-center rounded-md border border-dashed px-3 py-2"
                 :class="row.conflict && !selectedSide(row) ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-gray-200 bg-gray-50 text-gray-900'">
              {{ mergedFieldText(row) }}
            </div>
            <button type="button"
                    :class="cellClass(selectedSide(row) === sideForPerson(preview, rightCandidate.id), row.conflict, isBlank(valueForPerson(row, preview, rightCandidate.id)))"
                    :disabled="isBlank(valueForPerson(row, preview, rightCandidate.id)) || merging"
                    @click="pickField(row, rightCandidate.id)">
              {{ formatMergeValue(valueForPerson(row, preview, rightCandidate.id), row.key) || '—' }}
            </button>
          </div>
        </div>

        <section v-if="preview.customFields.length" class="overflow-x-auto rounded-lg border border-gray-200">
          <h3 class="border-b border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900">{{ tr('Custom fields') }}</h3>
          <div v-for="row in preview.customFields" :key="row.key" class="grid min-w-[40rem] grid-cols-[8.5rem_1fr_1fr_1fr] items-stretch gap-2 border-b border-gray-100 px-3 py-2 last:border-b-0">
            <div class="flex items-center font-medium text-gray-700">{{ row.label }}</div>
            <button type="button"
                    :class="cellClass(selectedSide(row, true) === sideForPerson(preview, leftCandidate.id), row.conflict, isBlank(valueForPerson(row, preview, leftCandidate.id)))"
                    :disabled="isBlank(valueForPerson(row, preview, leftCandidate.id)) || merging"
                    @click="pickField(row, leftCandidate.id, true)">
              {{ formatMergeValue(valueForPerson(row, preview, leftCandidate.id)) || '—' }}
            </button>
            <div class="flex min-h-11 items-center rounded-md border border-dashed px-3 py-2"
                 :class="row.conflict && !selectedSide(row, true) ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-gray-200 bg-gray-50 text-gray-900'">
              {{ mergedFieldText(row, true) }}
            </div>
            <button type="button"
                    :class="cellClass(selectedSide(row, true) === sideForPerson(preview, rightCandidate.id), row.conflict, isBlank(valueForPerson(row, preview, rightCandidate.id)))"
                    :disabled="isBlank(valueForPerson(row, preview, rightCandidate.id)) || merging"
                    @click="pickField(row, rightCandidate.id, true)">
              {{ formatMergeValue(valueForPerson(row, preview, rightCandidate.id)) || '—' }}
            </button>
          </div>
        </section>

        <section v-if="preview.emails.length" class="rounded-lg border border-gray-200 p-3">
          <h3 class="font-semibold text-gray-900">{{ tr('Email addresses') }}</h3>
          <p class="mt-1 text-gray-500">{{ tr('Distinct addresses are kept. Mark the primary contact.') }}</p>
          <ul class="mt-2 divide-y divide-gray-100">
            <li v-for="item in preview.emails" :key="item.id" class="flex flex-wrap items-center gap-3 py-2">
              <span class="min-w-0 grow break-all">{{ item.email }} <span v-if="item.side" class="text-xs text-gray-400">{{ sideName(item.side) }}</span></span>
              <label class="inline-flex items-center gap-1 text-xs text-gray-500">
                <input type="radio" name="primary-email" :checked="choices.primaryEmailId === item.id" :disabled="merging"
                       @change="choices.primaryEmailId = item.id">
                {{ tr('Primary') }}
              </label>
            </li>
          </ul>
        </section>

        <section v-if="preview.phones.length" class="rounded-lg border border-gray-200 p-3">
          <h3 class="font-semibold text-gray-900">{{ tr('Phone numbers') }}</h3>
          <p class="mt-1 text-gray-500">{{ tr('Distinct numbers are kept. Mark the primary contact.') }}</p>
          <ul class="mt-2 divide-y divide-gray-100">
            <li v-for="item in preview.phones" :key="item.id" class="flex flex-wrap items-center gap-3 py-2">
              <span class="min-w-0 grow">{{ item.number }} <span v-if="item.phoneType" class="text-gray-400">{{ fieldLabel(item.phoneType) }}</span></span>
              <label class="inline-flex items-center gap-1 text-xs text-gray-500">
                <input type="radio" name="primary-phone" :checked="choices.primaryPhoneId === item.id" :disabled="merging"
                       @change="choices.primaryPhoneId = item.id">
                {{ tr('Primary') }}
              </label>
            </li>
          </ul>
        </section>

        <section v-if="preview.addresses.length" class="rounded-lg border border-gray-200 p-3">
          <h3 class="font-semibold text-gray-900">{{ tr('Addresses') }}</h3>
          <p class="mt-1 text-gray-500">{{ tr('Distinct addresses are kept. Mark the primary address.') }}</p>
          <ul class="mt-2 divide-y divide-gray-100">
            <li v-for="item in preview.addresses" :key="item.id" class="flex flex-wrap items-center gap-3 py-2">
              <span class="min-w-0 grow break-words">{{ item.summary }}</span>
              <label class="inline-flex items-center gap-1 text-xs text-gray-500">
                <input type="radio" name="primary-address" :checked="choices.primaryAddressId === item.id" :disabled="merging"
                       @change="choices.primaryAddressId = item.id">
                {{ tr('Primary') }}
              </label>
            </li>
          </ul>
        </section>

        <section v-if="preview.photos.length" class="rounded-lg border border-gray-200 p-3">
          <h3 class="font-semibold text-gray-900">{{ tr('Photos') }}</h3>
          <p class="mt-1 text-gray-500">{{ tr('Pick the photos to keep.') }}</p>
          <ul class="mt-3 grid gap-3 sm:grid-cols-2">
            <li v-for="item in preview.photos" :key="item.id">
              <label class="flex items-center gap-3 rounded-lg border border-gray-200 p-2">
                <input type="checkbox" class="size-4 accent-sky-600" :checked="choices.photoIds.includes(item.id)" :disabled="merging"
                       @change="togglePhoto(item.id, ($event.target as HTMLInputElement).checked)">
                <CachedImage v-if="item.url" :src="item.url" alt="" class="h-14 w-14 rounded-md object-cover" />
                <span v-else class="flex h-14 w-14 items-center justify-center rounded-md bg-gray-100 text-xs text-gray-400">{{ tr('Photo') }}</span>
                <span class="text-xs text-gray-500">{{ sideName(item.side) }}</span>
              </label>
            </li>
          </ul>
        </section>

        <section v-if="preview.socialLinks.length" class="overflow-x-auto rounded-lg border border-gray-200">
          <h3 class="border-b border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900">{{ tr('Social links') }}</h3>
          <div v-for="link in preview.socialLinks" :key="link.key" class="grid min-w-[40rem] grid-cols-[8.5rem_1fr_1fr_1fr] items-stretch gap-2 border-b border-gray-100 px-3 py-2 last:border-b-0">
            <div class="flex items-center font-medium text-gray-700">{{ fieldLabel(link.type) }}</div>
            <button type="button" :class="cellClass(choices.socialLinks[link.key] === (leftCandidate.id === preview.survivorId ? link.survivorId : link.archivedId), link.conflict, !(leftCandidate.id === preview.survivorId ? link.survivorUrl : link.archivedUrl))"
                    :disabled="!(leftCandidate.id === preview.survivorId ? link.survivorId : link.archivedId) || merging"
                    @click="pickSocial(link.key, leftCandidate.id === preview.survivorId ? link.survivorId : link.archivedId)">
              {{ (leftCandidate.id === preview.survivorId ? link.survivorUrl : link.archivedUrl) || '—' }}
            </button>
            <div class="flex min-h-11 items-center rounded-md border border-dashed border-gray-200 bg-gray-50 px-3 py-2">
              {{ choices.socialLinks[link.key] === link.survivorId ? (link.survivorUrl || '—') : choices.socialLinks[link.key] === link.archivedId ? (link.archivedUrl || '—') : tr('Choose a value') }}
            </div>
            <button type="button" :class="cellClass(choices.socialLinks[link.key] === (rightCandidate.id === preview.survivorId ? link.survivorId : link.archivedId), link.conflict, !(rightCandidate.id === preview.survivorId ? link.survivorUrl : link.archivedUrl))"
                    :disabled="!(rightCandidate.id === preview.survivorId ? link.survivorId : link.archivedId) || merging"
                    @click="pickSocial(link.key, rightCandidate.id === preview.survivorId ? link.survivorId : link.archivedId)">
              {{ (rightCandidate.id === preview.survivorId ? link.survivorUrl : link.archivedUrl) || '—' }}
            </button>
          </div>
        </section>

        <p v-if="preview.categories.length" class="text-gray-600"><strong>{{ tr('Categories kept:') }}</strong> {{ preview.categories.map((item) => item.name).join(', ') }}.</p>
        <p v-if="preview.serviceTypes.length" class="text-gray-600"><strong>{{ tr('Service types kept:') }}</strong> {{ preview.serviceTypes.map((item) => item.name).join(', ') }}.</p>
        <ul v-if="preview.effects.length" class="list-disc space-y-1 pl-5 text-gray-600">
          <li v-for="effect in preview.effects" :key="effect.label">
            {{ effect.label.charAt(0).toUpperCase() + effect.label.slice(1) }}:
            <span v-if="effect.move">{{ effect.move }} {{ tr('moved or combined') }}</span><span v-if="effect.move && effect.leaveOnArchived">, </span><span v-if="effect.leaveOnArchived">{{ effect.leaveOnArchived }} {{ tr('left on the archived profile') }}</span>
          </li>
        </ul>

        <p v-if="conflictsLeft" class="text-sm text-amber-800">{{ tr('Choose a value for') }} {{ conflictsLeft }} {{ tr('conflicting') }} {{ conflictsLeft === 1 ? 'field' : 'fields' }}.</p>
        <p v-else-if="!listsReady(preview, choices)" class="text-sm text-amber-800">{{ tr('Mark a primary email, phone, or address.') }}</p>

        <label class="flex items-start gap-2 rounded-lg bg-gray-50 p-3">
          <input v-model="confirmed" type="checkbox" class="mt-0.5" :disabled="merging">
          <span>{{ tr('I’ve reviewed these changes and understand this merge cannot be reversed in the app.') }}</span>
        </label>
      </template>
    </div>

    <template #controls>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" class="rounded-md border border-gray-200 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50" :disabled="merging" @click="close">{{ tr('Cancel') }}</button>
        <button type="button" class="rounded-md bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                :disabled="!canMerge" @click="submitMerge">
          {{ merging ? tr('Merging…') : tr('Merge profiles') }}
        </button>
      </div>
    </template>
  </Dialog>
</template>
