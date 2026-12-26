<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import { axios as defaultAxios } from '@/axios'
import { emptyField, emptyTab, errorMessage, fieldKinds, type Definition, type Tab } from '@/components/people/customFields'
const api = inject<AxiosInstance>('axios', defaultAxios)
const tabs = ref<Tab[]>([])
const fields = ref<Definition[]>([])
const roles = ref<{id: number; name: string; key: string}[]>([])
const selected = ref<number | null>(null)
const tabDraft = ref<Tab | null>(null)
const fieldDraft = ref<Definition | null>(null)
const busy = ref(false)
const loading = ref(true)
const failure = ref('')
const notice = ref('')
const currentTab = computed(() => tabs.value.find(tab => tab.id === selected.value))
const currentFields = computed(() => fields.value.filter(field => field.tabId === selected.value).sort((a,b) => a.displayOrder - b.displayOrder || a.id - b.id))
const legacy = computed(() => fields.value.some(field => field.tabId == null))
const choiceField = computed(() => ['single_select','multi_select'].includes(fieldDraft.value?.fieldType || ''))
const selfAvailable = computed(() => !!tabs.value.find(tab => tab.id === fieldDraft.value?.tabId && !tab.sensitive))
const newOption = ref('')
function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) }
async function load() {
  loading.value = true; failure.value = ''
  try {
    const [t, f, r] = await Promise.all([api.get('/custom-fields/tabs'), api.get('/custom-fields', { params: { entity_type: 'person', include_inactive: true } }), api.get('/access/roles')])
    tabs.value = t.data; fields.value = f.data; roles.value = r.data.filter((role: {key:string}) => role.key !== 'superadmin')
    if (!tabs.value.some(tab => tab.id === selected.value) && !legacy.value) selected.value = tabs.value[0]?.id ?? null
  } catch (error) { failure.value = errorMessage(error) }
  finally { loading.value = false }
}
onMounted(load)
function select(id: number | null) { if (!busy.value) { selected.value = id; tabDraft.value = null; fieldDraft.value = null; failure.value = ''; notice.value = '' } }
function editTab(tab?: Tab) { fieldDraft.value = null; tabDraft.value = tab ? copy(tab) : {...emptyTab(), displayOrder: tabs.value.length * 10}; failure.value = '' }
function editField(field?: Definition) { tabDraft.value = null; fieldDraft.value = field ? copy(field) : {...emptyField(selected.value), displayOrder: currentFields.value.length * 10}; newOption.value = ''; failure.value = '' }
async function saveTab() {
  const tab = tabDraft.value; if (!tab || busy.value) return
  busy.value = true; failure.value = ''; notice.value = ''
  try {
    const payload = {...tab, expectedRevision: tab.id ? tab.revision : undefined}
    const { data } = tab.id ? await api.put('/custom-fields/tabs/' + tab.id, payload) : await api.post('/custom-fields/tabs', payload)
    selected.value = data.id; tabDraft.value = null; await load(); notice.value = 'Tab saved'
  } catch (error) { failure.value = errorMessage(error) }
  finally { busy.value = false }
}
function addOption() {
  const label = newOption.value.trim(); const field = fieldDraft.value
  if (!field || !label || field.options.some(option => option.value === label)) return
  field.options.push({value: label, label, active: true, displayOrder: field.options.length * 10})
  newOption.value = ''
}
async function saveField() {
  const field = fieldDraft.value; if (!field || busy.value) return
  busy.value = true; failure.value = ''; notice.value = ''
  try {
    const payload = {...field, entityType: 'person', selfService: selfAvailable.value ? field.selfService : 'hidden', expectedRevision: field.id ? field.revision : undefined}
    const { data } = field.id ? await api.put('/custom-fields/' + field.id, payload) : await api.post('/custom-fields', payload)
    selected.value = data.tabId ?? null; fieldDraft.value = null; await load(); notice.value = 'Field saved'
  } catch (error) { failure.value = errorMessage(error) }
  finally { busy.value = false }
}
</script>
<template>
  <main class="app-page">
    <div class="app-page-header"><div class="min-w-0"><p class="text-xs font-medium text-slate-500 mb-1">Settings / People</p><h1>Custom fields</h1><p class="text-sm text-slate-500 mt-2">Organise information your church needs into profile tabs.</p></div><button class="shrink-0 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white" @click="editTab()">+ New tab</button></div>
    <div v-if="loading" class="p-6 text-slate-500" role="status">Loading custom fields…</div>
    <div v-else class="app-page-section">
      <p v-if="failure" class="rounded-lg bg-red-50 p-3 text-sm text-red-800 mb-3" role="alert">{{ failure }} <button class="underline" @click="load">Reload</button></p>
      <p v-if="notice" class="rounded-lg bg-green-50 p-3 text-sm text-green-800 mb-3" role="status">{{ notice }}</p>
      <div class="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside class="rounded-xl border border-slate-200 bg-white self-start p-3">
          <p class="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Profile tabs</p>
          <button v-for="tab in tabs" :key="tab.id" type="button" class="flex items-center justify-between gap-2 w-full text-left rounded-lg p-3 text-sm font-medium mb-1" :class="selected === tab.id ? 'bg-sky-50 text-sky-800 ring-1 ring-sky-100' : 'text-slate-700 hover:bg-slate-50'" :disabled="busy" @click="select(tab.id)"><span class="break-words">{{ tab.name }}</span><span class="text-xs text-slate-500">{{ tab.active ? fields.filter(f => f.tabId === tab.id && f.active).length : 'Archived' }}</span></button>
          <button v-if="legacy" class="w-full text-left rounded-lg p-3 text-sm font-medium" :class="selected === null ? 'bg-sky-50 text-sky-800' : 'text-slate-700'" @click="select(null)">Additional details <span class="text-xs text-slate-500">· Admin only</span></button>
          <p v-if="!tabs.length && !legacy" class="px-2 py-4 text-sm text-slate-500">Create a tab such as Welcome &amp; follow-up or Training.</p>
        </aside>
        <div class="min-w-0 space-y-4">
          <section v-if="tabDraft" class="rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-semibold text-slate-800 mb-4">{{ tabDraft.id ? 'Edit tab' : 'Create a profile tab' }}</h2>
            <form class="space-y-4" @submit.prevent="saveTab">
              <label class="block"><span class="app-label">Tab name</span><input v-model="tabDraft.name" required maxlength="80" placeholder="e.g. Training & compliance" class="app-field w-full"></label>
              <label class="block"><span class="app-label">Display order</span><input v-model.number="tabDraft.displayOrder" type="number" min="0" max="10000" class="app-field w-full"></label>
              <div class="rounded-lg bg-slate-50 p-4 space-y-3"><h3 class="text-sm font-semibold text-slate-800">Privacy and access</h3><label class="flex gap-3 items-start text-sm"><input type="checkbox" v-model="tabDraft.sensitive" class="mt-1"><span><strong>Sensitive information</strong><br><span class="text-slate-500">Requires additional People sensitive permissions. Profile self-service is disabled.</span></span></label>
                <p class="text-xs text-slate-500">Superadmins have access. Other roles must also have People and Custom fields permissions. No selected roles means administrator only.</p>
                <div class="grid gap-3 sm:grid-cols-2"><div><p class="app-label">Can view</p><label v-for="role in roles" :key="role.id" class="flex items-center gap-2 text-sm py-1.5"><input v-model="tabDraft.readerRoleIds" type="checkbox" :value="role.id">{{ role.name }}</label></div><div><p class="app-label">Can edit answers</p><label v-for="role in roles" :key="role.id" class="flex items-center gap-2 text-sm py-1.5"><input v-model="tabDraft.editorRoleIds" type="checkbox" :value="role.id">{{ role.name }}</label></div></div>
              </div>
              <label class="flex items-center gap-2 text-sm"><input v-model="tabDraft.active" type="checkbox"> Active (archiving hides it but keeps responses)</label>
              <div class="flex justify-end gap-2"><button type="button" class="app-toolbar-btn" @click="tabDraft = null" :disabled="busy">Cancel</button><button class="rounded-lg bg-sky-700 px-4 py-2 text-white text-sm font-semibold" :disabled="busy">{{ busy ? 'Saving…' : 'Save tab' }}</button></div>
            </form>
          </section>
          <section v-else-if="currentTab || selected === null && legacy" class="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <header class="flex flex-wrap items-start justify-between gap-3 p-5 border-b border-slate-100"><div><h2 class="text-lg font-semibold text-slate-800">{{ currentTab?.name || 'Additional details' }}</h2><p class="text-xs text-slate-500 mt-1">{{ currentTab?.sensitive || !currentTab ? 'Restricted information' : 'General information' }} · {{ currentFields.length }} fields</p></div><div class="flex gap-2"><button v-if="currentTab" class="app-toolbar-btn" @click="editTab(currentTab)">Tab settings</button><button class="rounded-lg bg-sky-700 px-3 py-2 text-white text-sm font-medium" @click="editField()">+ Add field</button></div></header>
            <div v-if="!currentFields.length" class="p-6 text-sm text-slate-500">No fields yet. Add one to start collecting information.</div>
            <button v-for="field in currentFields" :key="field.id" type="button" class="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 last:border-0 w-full text-left hover:bg-slate-50" @click="editField(field)"><span class="min-w-0"><span class="block text-sm font-semibold text-slate-800 break-words">{{ field.name }}</span><span class="block text-xs text-slate-500 mt-1">{{ fieldKinds.find(kind => kind[0] === field.fieldType)?.[1] || field.fieldType }}{{ field.required ? ' · Required' : '' }}{{ !field.active ? ' · Archived' : '' }}</span></span><span class="text-sm text-sky-700">Edit</span></button>
          </section>
          <section v-if="fieldDraft" class="rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-semibold text-slate-800 mb-4">{{ fieldDraft.id ? 'Edit field' : 'Create a field' }}</h2>
            <form class="space-y-4" @submit.prevent="saveField">
              <div class="grid gap-4 sm:grid-cols-2"><label><span class="app-label">Field name</span><input v-model="fieldDraft.name" required maxlength="120" class="app-field w-full" placeholder="e.g. Safeguarding training date"></label><label><span class="app-label">Field type</span><select v-model="fieldDraft.fieldType" :disabled="!!fieldDraft.id" class="app-field w-full"><option v-for="kind in fieldKinds" :value="kind[0]" :key="kind[0]">{{ kind[1] }}</option></select></label></div>
              <label class="block"><span class="app-label">Help text (optional)</span><textarea v-model="fieldDraft.description" maxlength="500" class="app-field w-full" rows="2"></textarea></label>
              <div class="grid gap-4 sm:grid-cols-2"><label><span class="app-label">Profile tab</span><select v-model="fieldDraft.tabId" class="app-field w-full"><option :value="null">Additional details (admin only)</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{ tab.name }}</option></select></label><label><span class="app-label">Display order</span><input v-model.number="fieldDraft.displayOrder" type="number" min="0" max="10000" class="app-field w-full"></label></div>
              <div v-if="choiceField" class="rounded-lg bg-slate-50 p-4"><h3 class="text-sm font-semibold mb-3">Answer choices</h3><div v-for="option in fieldDraft.options" :key="option.value" class="flex items-center gap-2 mb-2"><input v-model="option.label" class="app-field min-w-0 flex-1" maxlength="120" aria-label="Choice label" required><label class="flex items-center gap-1 text-xs"><input v-model="option.active" type="checkbox">Active</label></div><div class="flex gap-2"><input v-model="newOption" class="app-field min-w-0 flex-1" placeholder="New choice" maxlength="120" @keydown.enter.prevent="addOption"><button type="button" class="app-toolbar-btn" @click="addOption">Add</button></div><p class="text-xs text-slate-500 mt-2">Retire a choice rather than deleting previous answers.</p></div>
              <label v-if="selfAvailable" class="block"><span class="app-label">Member self-service</span><select v-model="fieldDraft.selfService" class="app-field w-full"><option value="hidden">Hidden</option><option value="read_only">Read only</option><option value="fill_once">Fill if blank</option><option value="editable">Editable</option></select></label>
              <div class="flex flex-wrap gap-4 text-sm"><label class="flex items-center gap-2"><input v-model="fieldDraft.required" type="checkbox">Required when answering</label><label class="flex items-center gap-2"><input v-model="fieldDraft.active" type="checkbox">Active</label></div>
              <div class="flex justify-end gap-2"><button type="button" class="app-toolbar-btn" :disabled="busy" @click="fieldDraft = null">Cancel</button><button class="rounded-lg bg-sky-700 px-4 py-2 text-white text-sm font-semibold" :disabled="busy">{{ busy ? 'Saving…' : 'Save field' }}</button></div>
            </form>
          </section>
          <div v-if="!tabDraft && !currentTab && !legacy" class="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"><h2 class="font-semibold text-slate-700">Start with a profile tab</h2><p class="mt-2 text-sm text-slate-500">Keep related answers together, then choose the people allowed to see and edit them.</p><button class="mt-4 rounded-lg bg-sky-700 px-4 py-2 text-sm text-white" @click="editTab()">Create your first tab</button></div>
        </div>
      </div>
    </div>
  </main>
</template>
