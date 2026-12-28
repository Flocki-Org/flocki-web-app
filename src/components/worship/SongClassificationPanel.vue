<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import SongLabelInput from './SongLabelInput.vue'
import SongLabelReport from './SongLabelReport.vue'
import { classificationFields, labelIdentity, songLabelRoute, type SongClassification, type SongLabelKind, type SongLabelReason } from '@/views/Worship/songClassification'
import type { LibrarySong } from '@/views/Worship/songLibraryCache'

const props = defineProps<{ songId: number; songName?: string | null; classification: Partial<SongClassification>; editable?: boolean }>()
const emit = defineEmits<{ saved: [song: LibrarySong] }>()
const axios = inject<AxiosInstance>('axios')!
const open = ref(false)
const saving = ref(false)
const error = ref('')
const draft = ref<SongClassification>({ themes: [], tags: [], scriptureReferences: [] })
const reasons = ref<Record<string, SongLabelReason>>({})
const reportOpen = ref(false)
const expanded = ref<string | null>(null)
const activeLabel = ref<SongLabelReason | null>(null)
const viewReasons = computed(() => new Map((props.classification.labelReasons ?? []).map(entry =>
  [labelIdentity(entry.kind, entry.label), entry])))

function editReason(kind: SongLabelKind, label: string) {
  const key = labelIdentity(kind, label)
  reasons.value[key] ??= { kind, label, reason: '', connection: null, needsReview: false }
  activeLabel.value = reasons.value[key]!
}

const inputs = ref<Array<InstanceType<typeof SongLabelInput>>>([])
const hasEntries = computed(() => classificationFields.some(({ key }) => props.classification[key]?.length))

function edit() {
  for (const { key } of classificationFields) draft.value[key] = [...(props.classification[key] ?? [])]
  reasons.value = Object.fromEntries((props.classification.labelReasons ?? []).map(entry =>
    [labelIdentity(entry.kind, entry.label), { ...entry }]))
  activeLabel.value = null
  error.value = ''
  open.value = true
}

async function save() {
  if (saving.value || !props.editable) return
  inputs.value.forEach(input => input.commit())
  const payload = draft.value
  if (classificationFields.some(({ key }) => payload[key].length > 24 || payload[key].some(entry => entry.length > 100))) {
    error.value = tr('Use up to 24 entries per group, with up to 100 characters per entry.')
    return
  }
  const labelReasons = classificationFields.flatMap(({ key, kind }) => payload[key].flatMap(label => {
    const entry = reasons.value[labelIdentity(kind, label)]
    if (!entry || (!entry.reason.trim() && !entry.needsReview)) return []
    return [{ ...entry, label, reason: entry.reason.trim(), connection: entry.reason.trim() ? entry.connection : null }]
  }))
  saving.value = true
  error.value = ''
  try {
    const { data } = await axios.put<LibrarySong>(`/song/${props.songId}/classification`, { ...payload, labelReasons })
    emit('saved', data)
    open.value = false
  } catch {
    error.value = tr('Couldn\'t save these labels. Your edits are still here, so you can try again.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="app-panel p-5 lg:col-span-3" aria-labelledby="song-classification-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="song-classification-heading" class="text-base font-semibold text-gray-900">{{ tr('Themes, tags and Scripture') }}</h2>
      <div class="flex flex-wrap gap-2">
        <Button v-if="hasEntries" stealth @click="reportOpen = true">{{ tr('Label report') }}</Button>
        <Button v-if="editable" stealth @click="edit">{{ hasEntries ? tr('Edit labels') : tr('Add labels') }}</Button>
      </div>
    </div>
    <p v-if="!hasEntries" class="mt-2 text-sm text-gray-500">{{ tr('No labels yet.') }}</p>
    <dl v-else class="mt-3 grid gap-4 sm:grid-cols-3">
      <div v-for="{ key, kind, label } in classificationFields" :key="key">
        <dt class="text-xs font-semibold text-gray-500">{{ label }}</dt>
        <dd class="mt-2 flex flex-wrap gap-1.5">
          <template v-for="entry in classification[key] ?? []" :key="entry">
            <button v-if="viewReasons.has(labelIdentity(kind, entry))" type="button"
              class="max-w-full break-words rounded-full bg-indigo-50 px-2.5 py-1 text-sm text-indigo-900 hover:bg-indigo-100"
              :aria-expanded="expanded === labelIdentity(kind, entry)"
              :title="viewReasons.get(labelIdentity(kind, entry))?.reason || tr('Needs review')"
              @click="expanded = expanded === labelIdentity(kind, entry) ? null : labelIdentity(kind, entry)">
              {{ entry }} <span aria-hidden="true">ⓘ</span>
            </button>
            <router-link v-else class="max-w-full break-words rounded-full bg-gray-100 px-2.5 py-1 text-sm text-gray-800 no-underline hover:bg-gray-200"
              :to="songLabelRoute(kind, entry)">{{ entry }}</router-link>
            <div v-if="expanded === labelIdentity(kind, entry) && viewReasons.has(labelIdentity(kind, entry))"
              class="w-full break-words rounded-md bg-slate-50 p-2.5 text-sm text-slate-700">
              <p v-if="viewReasons.get(labelIdentity(kind, entry))?.connection" class="mb-1 text-xs font-semibold text-indigo-800">
                {{ viewReasons.get(labelIdentity(kind, entry))?.connection === 'direct_quote' ? tr('Direct quote') : tr('Clear allusion') }}
              </p>
              <p>{{ viewReasons.get(labelIdentity(kind, entry))?.reason || tr('No reason added yet.') }}</p>
              <p v-if="viewReasons.get(labelIdentity(kind, entry))?.needsReview" class="text-xs font-semibold text-amber-800">{{ tr('Needs review') }}</p>
              <router-link class="mt-1 inline-block text-xs text-indigo-700 underline" :to="songLabelRoute(kind, entry)">{{ tr('Find songs with this label') }}</router-link>
            </div>
          </template>
          <span v-if="!classification[key]?.length" class="text-sm text-gray-400">{{ tr('None') }}</span>
        </dd>
      </div>
    </dl>
    <Dialog :show="reportOpen" :title="tr('Song label report')" size="lg" @close="reportOpen = false">
      <p v-if="songName" class="mb-4 text-sm font-semibold text-slate-700">{{ songName }}</p>
      <SongLabelReport :classification="classification" />
    </Dialog>
    <Dialog :show="open" :title="tr('Edit song labels')" :is-form="true" @close="!saving && (open = false)" @submit="save">
      <div class="space-y-4">
        <p class="text-sm text-gray-600">{{ tr('Choose a suggested label or type a new one and press Enter. Add Scripture as a book, chapter and verse or verse range.') }}</p>
        <section v-for="{ key, kind, label, example } in classificationFields" :key="key" class="space-y-2">
          <SongLabelInput :id="`song-classification-${key}`" ref="inputs"
            v-model="draft[key]" :kind="key === 'scriptureReferences' ? undefined : key"
            :label="label" :example="example" :disabled="saving"
          />
          <details v-if="draft[key].length">
            <summary class="w-fit cursor-pointer text-xs font-semibold text-indigo-700">{{ tr('Add or edit reasons') }}</summary>
            <div class="mt-2 flex flex-wrap gap-1.5">
              <button v-for="entry in draft[key]" :key="entry" type="button" :disabled="saving"
                class="max-w-full break-words rounded-full border border-indigo-200 px-2.5 py-1 text-xs text-indigo-800"
                :aria-pressed="activeLabel?.kind === kind && activeLabel.label === entry"
                @click="editReason(kind, entry)">{{ entry }}{{ reasons[labelIdentity(kind, entry)]?.reason ? ' ✓' : '' }}</button>
            </div>
            <div v-if="activeLabel?.kind === kind && draft[key].includes(activeLabel.label)" class="mt-2 space-y-2 rounded-lg bg-slate-50 p-3">
              <label class="block text-sm font-medium">
                {{ tr('Why does “') }}{{ activeLabel.label }}{{ tr('” apply?') }} <span class="font-normal text-slate-500">{{ tr('(optional)') }}</span>
                <textarea v-model="activeLabel.reason" :disabled="saving" rows="2" maxlength="600" class="app-field mt-1" />
              </label>
              <label v-if="kind === 'scripture_references'" class="block text-sm">
                {{ tr('Scripture connection') }}
                <select v-model="activeLabel.connection" :disabled="saving" class="app-field mt-1">
                  <option :value="null">{{ tr('Not specified') }}</option>
                  <option value="direct_quote">{{ tr('Direct quote') }}</option>
                  <option value="clear_allusion">{{ tr('Clear allusion') }}</option>
                </select>
              </label>
              <label class="flex items-center gap-2 text-sm">
                <input v-model="activeLabel.needsReview" type="checkbox" :disabled="saving" /> {{ tr('Needs review') }}
              </label>
            </div>
          </details>
        </section>
        <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
      </div>
      <template #controls>
        <div class="flex justify-end gap-2">
          <Button stealth :disabled="saving" @click="open = false">{{ tr('Cancel') }}</Button>
          <Button type="submit" :disabled="saving">{{ saving ? tr('Saving…') : tr('Save labels') }}</Button>
        </div>
      </template>
    </Dialog>
  </section>
</template>
