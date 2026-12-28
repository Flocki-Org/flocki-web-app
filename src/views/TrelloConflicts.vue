<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import {
  CONFLICT_FIELD_LABELS,
  formatConflictValue,
  trelloApi,
  trelloError,
  type TrelloBoardMapping,
  type TrelloConflict,
} from '@/api/trello'

const props = defineProps<{ mappings: TrelloBoardMapping[] }>()

const mappingId = ref(props.mappings[0]?.id || '')
const items = ref<TrelloConflict[]>([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')

const selected = computed(() => props.mappings.find(item => item.id === mappingId.value) || null)

async function load() {
  if (!mappingId.value) {
    items.value = []
    return
  }
  loading.value = true
  error.value = ''
  try {
    items.value = await trelloApi.conflicts(mappingId.value)
  } catch (err) {
    items.value = []
    error.value = trelloError(err, 'Could not load Trello conflicts.').message
  } finally {
    loading.value = false
  }
}

async function resolve(conflict: TrelloConflict, choice: 'local' | 'external') {
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await trelloApi.resolveConflict(conflict.id, choice)
    notice.value = choice === 'local' ? tr('Kept the Flocki value.') : tr('Applied the Trello value.')
    await load()
  } catch (err) {
    error.value = trelloError(err, 'Could not resolve this conflict.').message
  } finally {
    busy.value = false
  }
}

watch(mappingId, () => { void load() })
watch(() => props.mappings.map(item => item.id).join(','), () => {
  if (!props.mappings.some(item => item.id === mappingId.value)) mappingId.value = props.mappings[0]?.id || ''
})
onMounted(load)
</script>

<template>
  <section class="app-panel tr-card" aria-labelledby="trello-conflicts-title">
    <div class="tr-section-header">
      <div>
        <h2 id="trello-conflicts-title">{{ tr('Conflicts') }}</h2>
        <p class="tr-muted mt-1">{{ tr('Unresolved fields stay open until you choose the Flocki or Trello value. Independent fields keep syncing.') }}</p>
      </div>
    </div>
    <label v-if="mappings.length" for="trello-conflict-mapping" class="tr-label">{{ tr('Mapped board') }}</label>
    <select v-if="mappings.length" id="trello-conflict-mapping" v-model="mappingId" class="app-field tr-input">
      <option v-for="mapping in mappings" :key="mapping.id" :value="mapping.id">
        {{ mapping.trelloBoardName || mapping.trelloBoardId }}
      </option>
    </select>
    <p v-if="notice" role="status" class="tr-alert mt-4" data-tone="success">{{ notice }}</p>
    <p v-if="error" role="alert" class="tr-alert mt-4" data-tone="danger">{{ error }}</p>
    <p v-else-if="loading" class="tr-empty" role="status">{{ tr('Loading conflicts…') }}</p>
    <div v-else-if="!mappings.length" class="tr-empty">
      <strong>{{ tr('No mapped boards yet.') }}</strong>
      <p>{{ tr('Map a board before reviewing conflicts.') }}</p>
    </div>
    <div v-else-if="!items.length" class="tr-empty">
      <strong>{{ tr('No open conflicts') }}{{ selected ? tr(' on this board') : '' }}.</strong>
      <p>{{ tr('Manual conflicts appear here when Flocki and Trello change the same field.') }}</p>
    </div>
    <ul v-else class="tr-conflict-list" :aria-label="tr('Open Trello conflicts')">
      <li v-for="conflict in items" :key="conflict.id" class="tr-conflict">
        <p class="font-semibold">{{ CONFLICT_FIELD_LABELS[conflict.field] || conflict.field }}</p>
        <dl class="tr-metadata">
          <div><dt>{{ tr('Baseline') }}</dt><dd>{{ formatConflictValue(conflict.baseline) }}</dd></div>
          <div><dt>Flocki</dt><dd>{{ formatConflictValue(conflict.localValue) }}</dd></div>
          <div><dt>Trello</dt><dd>{{ formatConflictValue(conflict.externalValue) }}</dd></div>
        </dl>
        <div class="tr-actions">
          <button type="button" class="tr-btn tr-small" :disabled="busy" @click="resolve(conflict, 'local')">{{ tr('Keep Flocki') }}</button>
          <button type="button" class="tr-btn tr-small tr-primary" :disabled="busy" @click="resolve(conflict, 'external')">{{ tr('Use Trello') }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-label { display: block; margin-top: 16px; font-size: 13px; color: #334155; font-weight: 650; }
.tr-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; margin-top: 8px; }
.tr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; cursor: pointer; }
.tr-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tr-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tr-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; }
.tr-alert[data-tone="success"] { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.tr-empty strong { color: #334155; font-size: 14px; }
.tr-conflict-list { list-style: none; padding: 0; margin: 16px 0 0; display: grid; gap: 12px; }
.tr-conflict { border-top: 1px solid #e2e8f0; padding-top: 12px; }
.tr-metadata { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 14px; font-size: 13px; margin-top: 10px; }
.tr-metadata dt { color: #64748b; margin-bottom: 3px; font-size: 12px; }
@media (max-width: 700px) {
  .tr-card { padding: 17px; }
  .tr-input { font-size: 16px; }
  .tr-metadata { grid-template-columns: minmax(0,1fr); }
  .tr-actions .tr-btn { flex: 1; }
}
</style>
