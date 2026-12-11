<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import SongLabelInput from './SongLabelInput.vue'
import { classificationFields, type SongClassification } from '@/views/Worship/songClassification'
import type { LibrarySong } from '@/views/Worship/songLibraryCache'

const props = defineProps<{ songId: number; classification: Partial<SongClassification>; editable?: boolean }>()
const emit = defineEmits<{ saved: [song: LibrarySong] }>()
const axios = inject<AxiosInstance>('axios')!
const open = ref(false)
const saving = ref(false)
const error = ref('')
const draft = ref<SongClassification>({ themes: [], tags: [], scriptureReferences: [] })
const inputs = ref<Array<InstanceType<typeof SongLabelInput>>>([])
const hasEntries = computed(() => classificationFields.some(({ key }) => props.classification[key]?.length))

function edit() {
  for (const { key } of classificationFields) draft.value[key] = [...(props.classification[key] ?? [])]
  error.value = ''
  open.value = true
}

async function save() {
  if (saving.value || !props.editable) return
  inputs.value.forEach(input => input.commit())
  const payload = draft.value
  if (Object.values(payload).some(entries => entries.length > 24 || entries.some(entry => entry.length > 100))) {
    error.value = 'Use up to 24 entries per group, with up to 100 characters per entry.'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const { data } = await axios.put<LibrarySong>(`/song/${props.songId}/classification`, payload)
    emit('saved', data)
    open.value = false
  } catch {
    error.value = "Couldn't save these labels. Your edits are still here, so you can try again."
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="app-panel p-5 lg:col-span-3" aria-labelledby="song-classification-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="song-classification-heading" class="text-base font-semibold text-gray-900">Themes, tags and Scripture</h2>
      <Button v-if="editable" stealth @click="edit">{{ hasEntries ? 'Edit labels' : 'Add labels' }}</Button>
    </div>
    <p v-if="!hasEntries" class="mt-2 text-sm text-gray-500">No labels yet.</p>
    <dl v-else class="mt-3 grid gap-4 sm:grid-cols-3">
      <div v-for="{ key, label } in classificationFields" :key="key">
        <dt class="text-xs font-semibold text-gray-500">{{ label }}</dt>
        <dd class="mt-2 flex flex-wrap gap-1.5">
          <router-link
            v-for="entry in classification[key] ?? []"
            :key="entry"
            class="max-w-full break-words rounded-full bg-gray-100 px-2.5 py-1 text-sm text-gray-800 no-underline hover:bg-gray-200"
            :to="{ name: 'songs', query: { q: entry } }"
          >{{ entry }}</router-link>
          <span v-if="!classification[key]?.length" class="text-sm text-gray-400">None</span>
        </dd>
      </div>
    </dl>
    <Dialog :show="open" title="Edit song labels" :is-form="true" @close="!saving && (open = false)" @submit="save">
      <div class="space-y-4">
        <p class="text-sm text-gray-600">Choose a suggested label or type a new one and press Enter. Add Scripture as a book, chapter and verse or verse range.</p>
        <SongLabelInput
          v-for="{ key, label, example } in classificationFields" :id="`song-classification-${key}`" :key="key" ref="inputs"
          v-model="draft[key]" :kind="key === 'scriptureReferences' ? undefined : key"
          :label="label" :example="example" :disabled="saving"
        />
        <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
      </div>
      <template #controls>
        <div class="flex justify-end gap-2">
          <Button stealth :disabled="saving" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save labels' }}</Button>
        </div>
      </template>
    </Dialog>
  </section>
</template>
