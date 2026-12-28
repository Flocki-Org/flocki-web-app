<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import SongSheetPreview from './SongSheetPreview.vue'
import { groupSongSheets, sameSheetKey, sheetTypes, sheetTypeLabels, type SheetType, type SongSheet } from './songSheets'

const props = defineProps<{ songId: number; songKey?: string | null; sheets: SongSheet[] }>()
const emit = defineEmits<{ updated: [sheets: SongSheet[]] }>()
const axios = inject<AxiosInstance>('axios')!
const groups = computed(() => groupSongSheets(props.sheets, props.songKey))
const selected = ref<Partial<Record<SheetType, number>>>({})
const editing = ref(false)
const busy = ref(false)
const replacing = ref<SongSheet | null>(null)
const uploadType = ref<SheetType>('LEAD')
const uploadKey = ref('')
const uploadFile = ref<File | null>(null)
const uploadError = ref('')
const message = ref('')

watch(() => props.songId, () => {
  selected.value = {}
  editing.value = false
  message.value = ''
})
watch(() => props.songKey, () => { selected.value = {} })

function startUpload(sheet?: SongSheet) {
  uploadError.value = ''
  message.value = ''
  replacing.value = sheet ?? null
  uploadType.value = sheet?.type ?? 'LEAD'
  uploadKey.value = sheet?.sheetKey ?? (props.songKey || '')
  uploadFile.value = null
  editing.value = true
}

function showSheet(group: ReturnType<typeof groupSongSheets>[number]) {
  return group.others.find(file => file.id === selected.value[group.type]) ?? group.preferred
}

async function upload() {
  if (busy.value) return
  const key = uploadKey.value.trim()
  const file = uploadFile.value
  uploadError.value = ''
  if (!file || !key) {
    uploadError.value = tr('Choose a PDF and enter the key it is written in.')
    return
  }
  if (!/^[A-Ga-g][#b♯♭]?[mM]?(?:\s*(?:->|→)\s*[A-Ga-g][#b♯♭]?[mM]?)?$/.test(key) && !replacing.value) {
    uploadError.value = tr('Enter a musical key, such as C, F# or Bbm.')
    return
  }
  if (!replacing.value && props.sheets.some(sheet => sheet.type === uploadType.value && sameSheetKey(sheet.sheetKey, key))) {
    uploadError.value = tr('A PDF already exists for that type and key. Use Replace PDF on that sheet.')
    return
  }
  const songId = props.songId
  busy.value = true
  try {
    if (await file.slice(0, 5).text() !== '%PDF-') {
      uploadError.value = tr('That file is not a PDF.')
      return
    }
    const body = new FormData()
    body.append('file', new Blob([file], { type: 'application/pdf' }), file.name)
    const method = replacing.value ? 'put' : 'post'
    // Use the exact stored key for replacements, including legacy spelling.
    const { data } = await axios[method]<{ sheets?: SongSheet[] | null }>('/song_sheet', body, {
      params: { song_id: songId, type: uploadType.value, sheet_key: replacing.value?.sheetKey ?? key },
    })
    if (songId !== props.songId) return
    emit('updated', data.sheets ?? [])
    const saved = data.sheets?.find(s => s.type === uploadType.value && sameSheetKey(s.sheetKey, key))
    if (saved) selected.value[saved.type] = saved.id
    message.value = method === 'put' ? 'PDF replaced.' : 'PDF uploaded.'
    editing.value = false
  } catch (err) {
    if (songId !== props.songId) return
    const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    uploadError.value = typeof detail === 'string' ? detail : tr('Couldn\'t save the PDF. Check the song’s sheets before retrying.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="app-panel p-5 lg:col-span-3" aria-labelledby="song-sheets-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="song-sheets-heading" class="text-base font-semibold text-gray-900">{{ tr('Song sheets') }}</h2>
        <p class="mt-1 text-sm text-slate-600">
          {{ songKey ? tr('Showing PDFs in the song’s default key (') + songKey + tr(') where available.') : tr('No default key is set. Choose an available key below.') }}
        </p>
      </div>
      <Button @click="startUpload()">{{ tr('Upload PDF') }}</Button>
    </div>
    <p v-if="message" role="status" class="mt-3 text-sm text-green-700">{{ message }}</p>
    <p v-if="!groups.length" class="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-500">{{ tr('No song sheets have been uploaded yet.') }}</p>
    <div v-else class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article v-for="group in groups" :key="group.type" class="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div class="flex items-start justify-between gap-2 px-3.5 pt-3.5">
          <div class="min-w-0">
            <h3 class="text-sm font-semibold text-slate-900">{{ sheetTypeLabels[group.type] }}</h3>
            <p v-if="showSheet(group)" class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
              <span>{{ showSheet(group)?.sheetKey }}</span>
              <span v-if="sameSheetKey(showSheet(group)?.sheetKey, songKey)" class="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{{ tr('Default') }}</span>
            </p>
          </div>
          <button v-if="showSheet(group)" type="button" class="app-link-btn shrink-0" @click="startUpload(showSheet(group))">{{ tr('Replace PDF') }}</button>
        </div>
        <div class="px-3.5 pb-3.5">
          <label v-if="group.others.length" class="mt-2 block text-sm text-slate-600">
            {{ sheetTypeLabels[group.type] }} {{ tr('key') }}
            <select class="app-field mt-1" :value="selected[group.type] ?? group.preferred?.id ?? ''" @change="selected[group.type] = Number(($event.target as HTMLSelectElement).value) || undefined">
              <option v-if="!group.preferred" value="">{{ tr('Choose a key') }}</option>
              <option v-if="group.preferred" :value="group.preferred.id">{{ group.preferred.sheetKey }} {{ tr('(default)') }}</option>
              <option v-for="file in group.others" :key="file.id" :value="file.id">{{ file.sheetKey }}</option>
            </select>
          </label>
          <template v-for="file in [showSheet(group)]" :key="(file?.id ?? '') + ':' + (file?.mediaItem?.id ?? '')">
            <SongSheetPreview v-if="file" :song-id="songId" :sheet="file" />
            <p v-else-if="songKey" class="mt-3 text-sm text-slate-500">{{ tr('No') }} {{ sheetTypeLabels[group.type].toLowerCase() }} {{ tr('PDF in') }} {{ songKey }}{{ tr('. Choose another key to preview it.') }}</p>
          </template>
        </div>
      </article>
    </div>
  </section>

  <Dialog :show="editing" :title="replacing ? tr('Replace song sheet PDF') : tr('Upload song sheet PDF')" :is-form="true" @close="!busy && (editing = false)" @submit="upload">
    <fieldset :disabled="busy" class="space-y-3">
      <legend class="sr-only">{{ tr('Song sheet details') }}</legend>
      <p v-if="uploadError" role="alert" class="text-sm text-red-700">{{ uploadError }}</p>
      <label class="block text-sm text-slate-700">
        {{ tr('Sheet type') }}
        <select v-model="uploadType" :disabled="Boolean(replacing)" class="app-field mt-1">
          <option v-for="type in sheetTypes" :key="type" :value="type">{{ sheetTypeLabels[type] }}</option>
        </select>
      </label>
      <label class="block text-sm text-slate-700">
        {{ tr('Key') }}
        <input v-model="uploadKey" :disabled="Boolean(replacing)" maxlength="20" class="app-field mt-1" :placeholder="tr('e.g. G or F#')" required />
      </label>
      <label class="block text-sm text-slate-700">
        {{ tr('PDF file') }}
        <input type="file" accept=".pdf,application/pdf" class="app-field mt-1" required @change="uploadFile = ($event.target as HTMLInputElement).files?.[0] ?? null" />
      </label>
      <p v-if="replacing" class="text-sm text-slate-500">{{ tr('This replaces the current PDF for this type and key.') }}</p>
    </fieldset>
    <template #controls>
      <div class="flex items-center justify-end gap-2">
        <Button stealth :disabled="busy" @click="editing = false">{{ tr('Cancel') }}</Button>
        <Button type="submit" :disabled="busy" :show-loader="busy">{{ replacing ? tr('Replace PDF') : tr('Upload PDF') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
