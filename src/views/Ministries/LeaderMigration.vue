<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import { rosterError } from '@/api/ministryRosters'

const emit = defineEmits<{ linked: [] }>()
const axios = inject<AxiosInstance>('axios')!
const path = '/services/service-leaders/migration'
interface Preview {
  groupName?: string; link: boolean; blocked: boolean; newMembers: number[]; revision: string
  assignments: { id: number; name: string; day: string; eligible: boolean }[]
}
const preview = ref<Preview>()
const importable = computed(() => preview.value?.assignments.filter(a => a.eligible).length || 0)
const error = ref('')
const saving = ref(false)
const notice = ref('')
async function load() {
  error.value = ''
  try { preview.value = (await axios.get<Preview>(path)).data }
  catch { error.value = 'Could not check existing service leaders.' }
}
onMounted(load)
async function migrate() {
  const row = preview.value
  if (!row || saving.value || !confirm('Apply these changes? Linked members inherit all configured member roles immediately.')) return
  saving.value = true
  try {
    const { data } = await axios.post<{ imported: number }>(path, null, { params: { revision: row.revision } })
    notice.value = 'Setup updated. Imported ' + data.imported + ' assignments without sending invitations.'
    emit('linked')
    window.dispatchEvent(new Event('flocki-pinned-ministries-changed'))
    await load()
  } catch (err) { error.value = rosterError(err, 'Setup failed. Reload and review the existing assignments.') }
  finally { saving.value = false }
}
</script>
<template>
  <div v-if="error || notice || preview?.link || preview?.blocked || preview?.assignments?.length" class="mb-4 space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm">
    <h2 class="font-semibold">Existing service leaders</h2>
    <p v-if="error" role="alert">{{ error }} <button class="underline" @click="load">Reload</button></p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="preview">
      <p v-if="preview.blocked">Review the existing group “{{ preview.groupName }}”. It is inactive or already linked to another ministry.</p>
      <p v-if="preview.link">Link “{{ preview.groupName }}” and add {{ preview.newMembers.length }} members. Check Ministry access before linking. The full Service Leader role can edit and finalise all services.</p>
      <ul class="max-h-48 overflow-y-auto">
        <li v-for="item in preview.assignments" :key="item.id">{{ item.day }} · {{ item.name }} · {{ item.eligible ? 'Ready to import' : 'Review manually' }}</li>
      </ul>
      <p v-if="importable">Import {{ importable }} upcoming assignments without sending invitations or recording acceptance.</p>
      <button v-if="preview.link || importable" :disabled="saving" class="app-link-btn" @click="migrate">Apply reviewed changes</button>
    </template>
  </div>
</template>
