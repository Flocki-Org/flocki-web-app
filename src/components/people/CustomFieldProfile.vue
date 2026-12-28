<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, nextTick, onUnmounted, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { axios as defaultAxios } from '@/axios'
import { formatAnswer, errorMessage, type Answer, type FieldProfile } from './customFields'
const props = withDefaults(defineProps<{ personId?: number | null; own?: boolean; pageTabs?: boolean; enabled?: boolean; communications?: boolean }>(), { enabled: true })
const api = inject<AxiosInstance>('axios', defaultAxios)
const path = computed(() => props.own ? '/auth/me/custom-fields' : '/people/' + props.personId + '/custom-fields/profile')
const profile = ref<FieldProfile | null>(null)
const selected = ref<number | null>(null)
const mainActive = ref(true)
const communicationsActive = ref(false)
const communicationsVisited = ref(false)
const tabList = ref<HTMLElement | null>(null)
const tabPrefix = computed(() => 'person-profile-' + (props.personId ?? 'own'))
const mainTabId = computed(() => tabPrefix.value + '-main-tab')
const mainPanelId = computed(() => tabPrefix.value + '-main-panel')
const customPanelId = computed(() => tabPrefix.value + '-custom-panel')
const commTabId = computed(() => tabPrefix.value + '-communications-tab')
const commPanelId = computed(() => tabPrefix.value + '-communications-panel')
const customTabId = (id: number | null) => tabPrefix.value + '-tab-' + (id ?? 'legacy')
const hasTabs = computed(() => Boolean(props.communications || profile.value?.sections.length))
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
  saving.value = false
  mainActive.value = true
  communicationsActive.value = false
  communicationsVisited.value = false
  profile.value = null
  changes.value = {}
  loading.value = true
  failure.value = ''
  if (!props.enabled) { loading.value = false; return }
  try {
    const { data } = await api.get<FieldProfile>(path.value)
    if (generation !== request) return
    profile.value = Array.isArray(data?.sections) ? data : null
    if (!profile.value?.sections.some(item => item.id === selected.value)) selected.value = profile.value?.sections[0]?.id ?? null
  } catch (error) {
    if (generation === request) failure.value = errorMessage(error)
  } finally { if (generation === request) loading.value = false }
}
watch([path, () => props.enabled], load, { immediate: true })
onUnmounted(() => { generation++ })
watch(() => props.communications, allowed => { if (!allowed) { communicationsVisited.value = false; if (communicationsActive.value) switchMain() } })
function startEdit() {
  changes.value = {}
  editing.value = true
  failure.value = ''
}
function switchTab(id: number | null) {
  if (editing.value || saving.value) return
  selected.value = id
  mainActive.value = false
  communicationsActive.value = false
  changes.value = {}
  failure.value = ''
}
function switchMain() {
  if (editing.value || saving.value) return
  mainActive.value = true
  communicationsActive.value = false
  changes.value = {}
  failure.value = ''
}
function switchCommunications() {
  if (editing.value || saving.value || !props.communications) return
  mainActive.value = false
  communicationsActive.value = true
  communicationsVisited.value = true
}
async function navigateTabs(event: KeyboardEvent) {
  if (editing.value || saving.value || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const buttons = Array.from(tabList.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
  const active = buttons.indexOf(event.target as HTMLButtonElement)
  if (active < 0 || !buttons.length) return
  event.preventDefault()
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (active + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  buttons[index]?.click()
  await nextTick()
  buttons[index]?.focus()
}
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
    if (generation === request) {
      profile.value = data
      editing.value = false
      changes.value = {}
      if (pageTabsSelectionMissing(data)) mainActive.value = true
    }
  } catch (error) { if (generation === request) failure.value = errorMessage(error) }
  finally { if (generation === request) saving.value = false }
}
function pageTabsSelectionMissing(data: FieldProfile) {
  return props.pageTabs && !data.sections.some(tab => tab.id === selected.value)
}
function inputType(field: Answer) {
  return ({ number: 'number', decimal: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' } as Record<string,string>)[field.fieldType] || 'text'
}
</script>
<template>
  <div>
  <div v-if="pageTabs && (hasTabs || loading || failure)" :class="own ? 'mb-5' : 'app-page-section mb-5'">
    <nav v-if="hasTabs" ref="tabList" role="tablist" :aria-label="tr('Person profile tabs')" class="flex gap-1 overflow-x-auto border-b border-gray-200 bg-white rounded-t-lg px-2 sm:px-3" @keydown="navigateTabs">
      <button :id="mainTabId" type="button" role="tab" :aria-selected="mainActive" :aria-controls="mainPanelId" :tabindex="mainActive ? 0 : -1" :disabled="editing || saving" class="shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600" :class="mainActive ? 'border-sky-600 text-sky-800' : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'" @click="switchMain">{{ tr('Profile') }}</button>
      <button v-for="tab in profile?.sections" :id="customTabId(tab.id)" :key="tab.id ?? 'legacy'" type="button" role="tab" :aria-selected="!mainActive && !communicationsActive && section?.id === tab.id" :aria-controls="customPanelId" :tabindex="!mainActive && !communicationsActive && section?.id === tab.id ? 0 : -1" :disabled="editing || saving" class="shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600 disabled:opacity-60" :class="!mainActive && !communicationsActive && section?.id === tab.id ? 'border-sky-600 text-sky-800' : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'" @click="switchTab(tab.id)">{{ tab.name }}</button>
      <button v-if="communications" :id="commTabId" type="button" role="tab" :aria-selected="communicationsActive" :aria-controls="commPanelId" :tabindex="communicationsActive ? 0 : -1" :disabled="editing || saving" class="shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-600 disabled:opacity-60" :class="communicationsActive ? 'border-sky-600 text-sky-800' : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'" @click="switchCommunications">{{ tr('Communications') }}</button>
    </nav>
    <p v-else-if="loading" role="status" class="text-xs text-gray-500">{{ tr('Loading profile tabs…') }}</p>
    <p v-if="editing" class="mt-2 text-xs text-gray-500">{{ tr('Save or cancel your changes before switching tabs.') }}</p>
    <p v-if="failure && mainActive" role="alert" class="mt-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{{ tr('Couldn\'t load custom profile tabs.') }} <button type="button" class="underline" @click="load">{{ tr('Retry') }}</button></p>
  </div>
  <div v-if="pageTabs" v-show="mainActive" :id="mainPanelId" :role="hasTabs ? 'tabpanel' : undefined" :aria-labelledby="hasTabs ? mainTabId : undefined">
    <slot />
  </div>
  <div v-if="!pageTabs || (!mainActive && !communicationsActive)" :class="pageTabs && !own ? 'app-page-section' : undefined">
  <section v-if="loading || failure || profile?.sections.length" :id="pageTabs ? customPanelId : undefined" :role="pageTabs ? 'tabpanel' : undefined" :aria-labelledby="pageTabs && section ? customTabId(section.id) : undefined" class="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
    <header class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
      <div><h2 class="text-base font-semibold text-slate-800">{{ pageTabs ? section?.name : own ? tr('My additional details') : tr('Custom details') }}</h2><p class="text-sm text-slate-500 mt-1">{{ tr('Information specific to your church') }}</p></div>
      <button v-if="!editing && section?.fields.some(field => field.canEdit)" class="app-action-secondary" type="button" @click="startEdit">{{ tr('Edit details') }}</button>
    </header>
    <p v-if="loading" class="p-5 text-sm text-slate-500" role="status">{{ tr('Loading additional details…') }}</p>
    <div v-if="failure" class="px-5 py-3 text-sm text-red-700 bg-red-50" role="alert">{{ failure }} <button type="button" class="underline ml-2" @click="load">{{ tr('Reload') }}</button></div>
    <div v-if="profile?.sections.length">
      <nav v-if="!pageTabs" :aria-label="tr('Custom profile sections')" class="flex flex-wrap gap-2 px-5 py-3 bg-slate-50 border-b border-slate-100">
        <button v-for="tab in profile.sections" :key="tab.id ?? 'legacy'" type="button" :disabled="editing || saving" :aria-pressed="section?.id === tab.id" class="rounded-lg px-3 py-2 text-sm font-medium" :class="section?.id === tab.id ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white'" @click="switchTab(tab.id)">{{ tab.name }}</button>
      </nav>
      <form v-if="section" class="p-5" @submit.prevent="save">
        <div class="grid gap-5 sm:grid-cols-2">
          <div v-for="field in section.fields" :key="field.id" class="min-w-0" :class="field.fieldType === 'long_text' ? 'sm:col-span-2' : ''">
            <label :for="'custom-answer-' + field.id" class="block text-sm font-medium text-slate-600">{{ field.name }} <span v-if="editing && field.required && field.canEdit" class="text-red-600">*</span></label>
            <p v-if="field.description" class="mt-1 text-xs text-slate-500">{{ field.description }}</p>
            <template v-if="editing && field.canEdit">
              <textarea v-if="field.fieldType === 'long_text'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" rows="3" maxlength="10000" :value="String(value(field) ?? '')" @input="set(field, ($event.target as HTMLTextAreaElement).value)" />
              <select v-else-if="field.fieldType === 'boolean'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :value="value(field) === true ? 'true' : value(field) === false ? 'false' : ''" @change="set(field, ($event.target as HTMLSelectElement).value === '' ? null : ($event.target as HTMLSelectElement).value === 'true')"><option value="">{{ tr('Not answered') }}</option><option value="true">{{ tr('Yes') }}</option><option value="false">{{ tr('No') }}</option></select>
              <select v-else-if="field.fieldType === 'single_select'" :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :value="String(value(field) ?? '')" @change="set(field, ($event.target as HTMLSelectElement).value)"><option value="">{{ tr('Not answered') }}</option><option v-for="option in field.options.filter(o => o.active || o.value === value(field))" :key="option.value" :value="option.value" :disabled="!option.active">{{ option.label }}{{ option.active ? '' : tr(' (retired)') }}</option></select>
              <div v-else-if="field.fieldType === 'multi_select'" class="mt-2 flex flex-wrap gap-2"><label v-for="option in field.options.filter(o => o.active || (Array.isArray(value(field)) && (value(field) as string[]).includes(o.value)))" :key="option.value" class="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" :checked="Array.isArray(value(field)) && (value(field) as string[]).includes(option.value)" @change="toggle(field, option.value, ($event.target as HTMLInputElement).checked)">{{ option.label }}{{ option.active ? '' : tr(' (retired)') }}</label></div>
              <input v-else :id="'custom-answer-' + field.id" class="app-field w-full mt-2" :type="inputType(field)" :step="field.fieldType === 'decimal' ? '0.0001' : undefined" :value="String(value(field) ?? '')" maxlength="1000" @input="set(field, ($event.target as HTMLInputElement).value)">
            </template>
            <p v-else class="mt-2 whitespace-pre-wrap break-words text-sm text-slate-900" :class="field.value == null ? 'text-slate-400' : ''">{{ formatAnswer(field) }}</p>
          </div>
        </div>
        <div v-if="editing" class="flex justify-end flex-wrap gap-2 mt-5 pt-4 border-t border-slate-100">
          <button class="app-action-secondary" type="button" :disabled="saving" @click="editing = false; changes = {}; failure = ''">{{ tr('Cancel') }}</button>
          <button class="app-action-primary" type="submit" :disabled="saving || !Object.keys(changes).length">{{ saving ? tr('Saving…') : tr('Save changes') }}</button>
        </div>
      </form>
    </div>
  </section>
  </div>
  <div v-if="pageTabs && communications && communicationsVisited" v-show="communicationsActive" :id="commPanelId" role="tabpanel" :aria-labelledby="commTabId" :class="own ? undefined : 'app-page-section'">
    <slot name="communications" />
  </div>
  </div>
</template>
