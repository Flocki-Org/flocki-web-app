<script setup lang="ts">
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import Dialog from '@/components/Widgets/Dialog.vue'

type Candidate = {
  id: number
  firstName?: string | null
  lastName?: string | null
  preferredName?: string | null
}
type Review = {
  token: string
  copyFields: string[]
  conflicts: Record<string, { keep: string; archive: string }>
  blockers: string[]
  effects: { label: string; move: number; leaveOnArchived: number }[]
}
const props = defineProps<{ show: boolean; people: Candidate[] }>()
const emit = defineEmits<{ close: []; merged: [personId: number] }>()
const axios = inject<AxiosInstance>('axios')
const primaryId = ref<number | null>(null)
const duplicate = computed(() => props.people.find((person) => person.id !== primaryId.value))
const primary = computed(() => props.people.find((person) => person.id === primaryId.value))
const review = ref<Review | null>(null)
const confirmed = ref(false)
const reviewing = ref(false)
const merging = ref(false)
const error = ref('')
let requestVersion = 0

function clearReview() {
  requestVersion++
  review.value = null
  reviewing.value = false
  confirmed.value = false
  error.value = ''
}

watch(() => [props.show, props.people.map(({ id }) => id).join(',')], () => {
  primaryId.value = null
  clearReview()
})
watch(primaryId, clearReview)

function name(person: Candidate) {
  return [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ') || 'Unnamed profile'
}

function fieldLabel(field: string) {
  const words = field.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase()
}

function messageOf(err: unknown, fallback: string) {
  const problem = err as { response?: { data?: { detail?: unknown } } }
  const detail = problem.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

async function getReview() {
  if (!axios || !primary.value || !duplicate.value || reviewing.value || merging.value) return
  clearReview()
  const version = requestVersion
  reviewing.value = true
  try {
    const response = await axios.post('/people/merge/preview', {
      primaryId: primary.value.id,
      duplicateId: duplicate.value.id,
    })
    if (requestVersion === version) review.value = response.data
  } catch (err) {
    if (requestVersion === version) error.value = messageOf(err, 'Could not review these profiles.')
  } finally {
    if (requestVersion === version) reviewing.value = false
  }
}

async function submitMerge() {
  const plan = review.value
  if (!axios || !primary.value || !duplicate.value || !plan || plan.blockers.length || !confirmed.value || merging.value) return
  const retainedId = primary.value.id
  merging.value = true
  error.value = ''
  try {
    await axios.post('/people/merge', { primaryId: retainedId, duplicateId: duplicate.value.id, token: plan.token })
    emit('merged', retainedId)
  } catch (err) {
    clearReview()
    error.value = messageOf(err, 'Could not merge these profiles. Review the profiles before trying again.')
  } finally {
    merging.value = false
  }
}

function close() {
  if (!merging.value) emit('close')
}
</script>

<template>
  <Dialog :show="show" title="Review duplicate profiles" size="lg" @close="close">
    <p class="mb-3 text-sm text-slate-700">Choose the profile to keep. The other profile will be archived, not deleted.</p>
    <fieldset class="grid gap-2 sm:grid-cols-2" :disabled="merging">
      <legend class="mb-1 text-sm font-semibold text-slate-900">Keep this profile</legend>
      <label v-for="candidate in people" :key="candidate.id"
             class="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm">
        <input v-model="primaryId" type="radio" name="primary-profile" :value="candidate.id" class="shrink-0">
        <span class="min-w-0 break-words">{{ name(candidate) }} <span class="text-slate-500">#{{ candidate.id }}</span></span>
      </label>
    </fieldset>

    <p v-if="error" role="alert" class="mt-3 rounded bg-red-50 p-3 text-sm text-red-900">{{ error }}</p>
    <div v-if="review" class="mt-4 space-y-3 text-sm" aria-live="polite">
      <div v-if="review.blockers.length" class="rounded-lg bg-amber-50 p-3 text-amber-950">
        <p class="font-semibold">These profiles cannot be merged yet</p>
        <ul class="list-disc space-y-1 pl-5">
          <li v-for="problem in review.blockers" :key="problem">{{ problem }}</li>
        </ul>
      </div>
      <template v-else>
        <p><strong>{{ primary && name(primary) }}</strong> stays active. <strong>{{ duplicate && name(duplicate) }}</strong> is archived.</p>
        <div v-if="Object.keys(review.conflicts).length" class="rounded-lg border border-slate-200 p-3">
          <h4 class="font-semibold">Different profile values</h4>
          <p class="mb-2 text-slate-600">The profile you keep wins. The other values stay on the archived record.</p>
          <dl class="divide-y divide-slate-100">
            <div v-for="(conflict, field) in review.conflicts" :key="field" class="grid gap-1 py-2 sm:grid-cols-3">
              <dt class="font-medium">{{ fieldLabel(String(field)) }}</dt>
              <dd class="min-w-0 break-words"><strong>Keep:</strong> {{ conflict.keep }}</dd>
              <dd class="min-w-0 break-words"><strong>Archive:</strong> {{ conflict.archive }}</dd>
            </div>
          </dl>
        </div>
        <p v-if="review.copyFields.length"><strong>Fill empty fields:</strong> {{ review.copyFields.map(fieldLabel).join(', ') }}.</p>
        <ul v-if="review.effects.length" class="list-disc space-y-1 pl-5">
          <li v-for="effect in review.effects" :key="effect.label">
            {{ effect.label.charAt(0).toUpperCase() + effect.label.slice(1) }}:
            <span v-if="effect.move">{{ effect.move }} moved or combined</span><span v-if="effect.move && effect.leaveOnArchived">, </span><span v-if="effect.leaveOnArchived">{{ effect.leaveOnArchived }} left on the archived profile</span>
          </li>
        </ul>
        <label class="flex items-start gap-2 rounded-lg bg-slate-50 p-3">
          <input v-model="confirmed" type="checkbox" class="mt-0.5" :disabled="merging">
          <span>I’ve reviewed these changes and understand this merge cannot be reversed in the app.</span>
        </label>
      </template>
    </div>

    <template #controls>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" class="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50" :disabled="merging" @click="close">Cancel</button>
        <button v-if="!review || review.blockers.length" type="button" class="rounded-md bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                :disabled="primaryId === null || reviewing" @click="getReview">
          {{ reviewing ? 'Reviewing…' : review ? 'Review again' : 'Review merge' }}
        </button>
        <button v-else type="button" class="rounded-md bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50" :disabled="!confirmed || merging" @click="submitMerge">
          {{ merging ? 'Merging…' : 'Merge profiles' }}
        </button>
      </div>
    </template>
  </Dialog>
</template>
