<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { memberLabel, draftsFromMemberMappings, payloadFromPeopleDrafts, setPersonMember, validatePeopleMappings, type PeopleMappingDraft } from '@/trelloPeople'
import { trelloApi, trelloError, type TrelloMemberWorkspace } from '@/api/trello'

const props = defineProps<{ mappingId: string }>()
const emit = defineEmits<{ close: []; saved: [workspace: TrelloMemberWorkspace] }>()

const loading = ref(true)
const busy = ref(false)
const error = ref('')
const workspace = ref<TrelloMemberWorkspace | null>(null)
const drafts = ref<PeopleMappingDraft[]>([])

const validationError = computed(() => {
  if (!workspace.value) return null
  return validatePeopleMappings(drafts.value, workspace.value.people, workspace.value.members)
})
const mappedCount = computed(() => payloadFromPeopleDrafts(drafts.value).length)

function memberFor(personId: number) {
  return drafts.value.find(item => item.personId === personId)?.trelloMemberId || ''
}

function changeMember(personId: number, value: string) {
  drafts.value = setPersonMember(drafts.value, personId, value)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    workspace.value = await trelloApi.members(props.mappingId)
    drafts.value = draftsFromMemberMappings(workspace.value.mappings)
  } catch (err) {
    workspace.value = null
    error.value = trelloError(err, 'Could not load people mappings.').message
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!workspace.value) return
  const problem = validationError.value
  if (problem) {
    error.value = problem
    return
  }
  busy.value = true
  error.value = ''
  try {
    const saved = await trelloApi.saveMembers(props.mappingId, payloadFromPeopleDrafts(drafts.value))
    workspace.value = saved
    drafts.value = draftsFromMemberMappings(saved.mappings)
    emit('saved', saved)
  } catch (err) {
    error.value = trelloError(err, 'Could not save people mappings.').message
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="app-panel tr-card" aria-labelledby="trello-people-title">
    <div class="tr-section-header">
      <div>
        <p class="tr-eyebrow">{{ tr('People mapping') }}</p>
        <h2 id="trello-people-title">{{ tr('Confirm Flocki people and Trello members') }}</h2>
        <p class="tr-muted mt-1">{{ tr('Map people, not user accounts. Names and emails are never matched automatically. Mapping does not create people, invite members, or grant permissions.') }}</p>
      </div>
      <button type="button" class="tr-btn" :disabled="busy" @click="emit('close')">{{ tr('Close') }}</button>
    </div>

    <p v-if="error" role="alert" class="tr-alert mt-4" data-tone="danger">{{ error }}</p>
    <p v-else-if="loading" class="tr-empty" role="status">{{ tr('Loading people and Trello members…') }}</p>

    <template v-else-if="workspace">
      <p class="tr-alert mt-4" data-tone="neutral">{{ tr('The API returned') }} {{ workspace.suggestions.length }} {{ tr('suggestions. Confirm every mapping yourself.') }}</p>
      <div class="tr-people-table" role="table" :aria-label="tr('People mappings')">
        <div class="tr-people-head" role="row">
          <span role="columnheader">{{ tr('Flocki person') }}</span>
          <span role="columnheader">{{ tr('Trello member') }}</span>
        </div>
        <div v-for="person in workspace.people" :key="person.id" class="tr-people-row" role="row">
          <div role="cell"><strong>{{ person.name }}</strong></div>
          <div role="cell">
            <label class="sr-only" :for="'trello-person-' + person.id">{{ tr('Trello member for') }} {{ person.name }}</label>
            <select
              :id="'trello-person-' + person.id"
              class="app-field tr-input"
              :value="memberFor(person.id)"
              :disabled="busy"
              @change="changeMember(person.id, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ tr('Unmapped') }}</option>
              <option v-for="member in workspace.members" :key="member.id" :value="member.id">{{ memberLabel(member) }}</option>
            </select>
          </div>
        </div>
      </div>
      <p v-if="!workspace.people.length" class="tr-help">{{ tr('This ministry has no people to map.') }}</p>
      <p class="tr-help">{{ mappedCount }} {{ tr('confirmed') }} {{ mappedCount === 1 ? 'mapping' : 'mappings' }}{{ tr('. Unmapped people and Trello members stay valid.') }}</p>
      <p v-if="workspace.unmappedMembers.length" class="tr-help">
        {{ tr('Unmapped Trello members:') }} {{ workspace.unmappedMembers.map(memberLabel).join(', ') }}
      </p>
      <p v-if="validationError" class="tr-alert" data-tone="warning">{{ validationError }}</p>
      <div class="tr-actions">
        <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="save">{{ tr('Confirm mappings') }}</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.tr-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.tr-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.tr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; cursor: pointer; }
.tr-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tr-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; }
.tr-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.tr-people-table { display: grid; gap: 8px; margin-top: 16px; }
.tr-people-head, .tr-people-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.4fr); gap: 8px; align-items: center; }
.tr-people-head { font-size: 12px; font-weight: 650; color: #64748b; }
.tr-people-row { padding: 10px 0; border-top: 1px solid #e2e8f0; }
@media (max-width: 700px) {
  .tr-card { padding: 17px; }
  .tr-people-head { display: none; }
  .tr-people-row { grid-template-columns: minmax(0,1fr); }
  .tr-input { font-size: 16px; }
  .tr-actions .tr-btn { flex: 1; }
}
</style>
