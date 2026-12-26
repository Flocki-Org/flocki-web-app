<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { axios as defaultAxios } from '@/axios'
import { formatAnswer, errorMessage, type Answer, type FieldProfile } from './customFields'
const props = defineProps<{ personId?: number | null; own?: boolean }>()
const api = inject<AxiosInstance>('axios', defaultAxios)
const path = computed(() => props.own ? '/auth/me/custom-fields' : '/people/' + props.personId + '/custom-fields/profile')
const profile = ref<FieldProfile | null>(null)
const selected = ref<number | null>(null)
const editing = ref(false)
const changes = ref<Record<number, unknown>>({})
const failure = ref('')
const loading = ref(false)
const saving = ref(false)
let generation = 0
const section = computed(() => profile.value?.sections.find(item => item.id === selected.value) || profile.value?.sections[0])
async function load() {
  const request = ++generation
  editing.value = false
  profile.value = null
  changes.value = {}
  loading.value = true
  failure.value = ''
  try {
    const { data } = await api.get<FieldProfile>(path.value)
    if (generation !== request) return
    profile.value = Array.isArray(data?.sections) ? data : null
    if (!profile.value?.sections.some(item => item.id === selected.value)) selected.value = profile.value?.sections[0]?.id ?? null
  } catch (error) {
    if (generation === request) failure.value = errorMessage(error)
  } finally { if (generation === request) loading.value = false }
}
watch(path, load, { immediate: true })
function startEdit() {
  changes.value = {}
  editing.value = true
  failure.value = ''
}
function switchTab(id: number | null) { selected.value = id; editing.value = false; changes.value = {}; failure.value = '' }
function value(field: Answer) {
  return Object.prototype.hasOwnProperty.call(changes.value, field.id) ? changes.value[field.id] : field.value
}
function set(field: Answer, val: unknown) { changes.value[field.id] = val }
function toggle(field: Answer, option: string, checked: boolean) {
  const existing = Array.isArray(value(field)) ? value(field) as string[] : []
  set(field, checked ? [...existing, option] : existing.filter(item => item !== option))
}
async function save() {
  if (!profile.value || saving.value) return
  const request = generation
  saving.value = true
  failure.value = ''
  try {
    const { data } = await api.patch<FieldProfile>(path.value, {
      revision: profile.value.revision,
      changes: Object.entries(changes.value).map(([id, val]) => ({ fieldId: Number(id), value: val === '' ? null : val })),
    })
    if (generation === request) { profile.value = data; editing.value = false; changes.value = {} }
  } catch (error) { if (generation === request) failure.value = errorMessage(error) }
  finally { saving.value = false }
}
function inputType(field: Answer) {
  return ({ number: 'number', decimal: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' } as Record<string,string>)[field.fieldType] || 'text'
}
</script>
<template>
  <section v-if="loading || failure || profile?.sections.length" class="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
    <header class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
      <div><h2 class="text-base font-semibold text-slate-800">{{ own ? 'My additional details' : 'Custom details' }}</h2><p class="text-sm text-slate-500 mt-1">Information specific to your church</p></div>
      <button v-if="!editing && section?.fields.some(field => field.canEdit)" class="app-toolbar-btn" @click="startEdit">Edit details</button>
    </header>
    <p v-if="loading" class="p-5 text-sm text-slate-500" role="status">Loading additional details…</p>
    <div v-if="failure" class="px-5 py-3 text-sm text-red-700 bg-red-50" role="alert">{{ failure }} <button type="button" class="underline ml-2" @click="load">Reload</button></div>
    <div v-if="profile?.sections.length">
      <nav aria-label="Custom profile sections" class="flex flex-wrap gap-2 px-5 py-3 bg-slate-50 border-b border-slate-100">
        <button v-for="tab in profile.sections" :key="tab.id ?? 'legacy'" type="button" :disabled="editing || saving" :aria-pressed="section?.id === tab.id" class="rounded-lg px-3 py-2 text-sm font-medium" :class="section?.id === tab.id ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white'" @click="switchTab(tab.id)">{{ tab.name }}</button>
      </nav>
      <form v-if="section" class="p-5" @submit.prevent="save">
        <div class="grid gap-5 sm:grid-cols-2">
          <div v-for="field in section.fields" :key="field.id" class="min-w-0" :class="field.fieldType === 'long_text' ? 'sm:col-span-2' : ''">
            <label :for="'custom-answer-' + field.id" class="block text-sm font-medium text-slate-600">{{ field.name }} <span v-if="editing && field.required && field.canEdit" class="text-red-600">*</span></label>
            <p v-if="field.description" class="mt-1 text-xs text-slate-500">{{ field.description }}</p>
            <template v-if="editing && field.canEdit">
              <textarea v-if="field.fieldType === 'long_text'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" rows="3" maxlength="10000" :value="String(value(field) ?? '')" @input="set(field, ($event.target as HTMLTextAreaElement).value)" />
              <select v-else-if="field.fieldType === 'boolean'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :value="value(field) === true ? 'true' : value(field) === false ? 'false' : ''" @change="set(field, ($event.target as HTMLSelectElement).value === '' ? null : ($event.target as HTMLSelectElement).value === 'true')"><option value="">Not answered</option><option value="true">Yes</option><option value="false">No</option></select>
              <select v-else-if="field.fieldType === 'single_select'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :value="String(value(field) ?? '')" @change="set(field, ($event.target as HTMLSelectElement).value)"><option value="">Not answered</option><option v-for="option in field.options.filter(o => o.active || o.value === value(field))" :key="option.value" :value="option.value" :disabled="!option.active">{{ option.label }}{{ option.active ? '' : ' (retired)' }}</option></select>
              <div v-else-if="field.fieldType === 'multi_select'" class="mt-2 flex flex-wrap gap-2"><label v-for="option in field.options.filter(o => o.active || (Array.isArray(value(field)) && (value(field) as string[]).includes(o.value)))" :key="option.value" class="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" :checked="Array.isArray(value(field)) && (value(field) as string[]).includes(option.value)" @change="toggle(field, option.value, ($event.target as HTMLInputElement).checked)">{{ option.label }}{{ option.active ? '' : ' (retired)' }}</label></div>
              <input v-else :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :type="inputType(field)" :step="field.fieldType === 'decimal' ? '0.0001' : undefined" :value="String(value(field) ?? '')" maxlength="1000" @input="set(field, ($event.target as HTMLInputElement).value)">
            </template>
            <p v-else class="mt-2 whitespace-pre-wrap break-words text-sm text-slate-900" :class="field.value == null ? 'text-slate-400' : ''">{{ formatAnswer(field) }}</p>
          </div>
        </div>
        <div v-if="editing" class="flex justify-end flex-wrap gap-2 mt-5 pt-4 border-t border-slate-100">
          <button class="app-toolbar-btn" type="button" :disabled="saving" @click="editing = false; changes = {}; failure = ''">Cancel</button>
          <button class="rounded-lg bg-sky-700 text-white px-4 py-2 text-sm font-medium disabled:opacity-50" :disabled="saving || !Object.keys(changes).length">{{ saving ? 'Saving…' : 'Save changes' }}</button>
        </div>
      </form>
    </div>
  </section>
</template>
