<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import type { AxiosInstance } from 'axios'

defineProps<{ currentLabel?: string; canPin?: boolean }>()
const type = defineModel<string>('ministryType', { required: true })
const customTypeLabel = defineModel<string>('customTypeLabel', { required: true })
const showInMainMenu = defineModel<boolean>('showInMainMenu', { required: true })
const addressMapEnabled = defineModel<boolean>('addressMapEnabled', { required: true })
const rosterEnabled = defineModel<boolean>('rosterEnabled', { required: true })
const eventsEnabled = defineModel<boolean>('eventsEnabled', { required: true })
const tasksEnabled = defineModel<boolean>('tasksEnabled', { required: true })
const axios = inject<AxiosInstance>('axios')!
const options = ref<{ key: string; label: string; inUse: boolean }[]>([])
const loading = ref(true)
const failed = ref(false)

async function loadTypes() {
  loading.value = true
  failed.value = false
  try {
    options.value = (await axios.get('/departments/types')).data
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(loadTypes)
</script>

<template>
  <div class="space-y-4">
    <div class="space-y-1">
      <label class="block text-sm">
        <span class="app-label">Ministry type</span>
        <select v-model="type" class="app-field" :required="!currentLabel" :disabled="loading || failed">
          <option value="" :disabled="!currentLabel">{{ currentLabel || (loading ? 'Loading types…' : 'Choose a type') }}</option>
          <option v-for="option in options" :key="option.key" :value="option.key" :disabled="option.inUse">{{ option.label }}{{ option.inUse ? ' (in use)' : '' }}</option>
          <option value="custom">Custom type</option>
        </select>
      </label>
      <p v-if="type === 'service-leading'" class="mt-2 text-sm text-sky-800">The coordinator schedules services. Add eligible leaders through Groups and review automatic roles under Users &amp; Access.</p>
      <p v-if="failed" role="alert" class="text-sm text-red-700">Could not load ministry types. <button type="button" class="app-link-btn" @click="loadTypes">Try again</button></p>
      <p v-else class="text-xs text-slate-500">Each type can be used once. Renaming a ministry doesn’t change its type.</p>
    </div>
    <label v-if="type === 'custom'" class="block text-sm">
      <span class="app-label">Custom type name</span>
      <input v-model="customTypeLabel" class="app-field" placeholder="e.g. Welcome team" maxlength="100" required />
    </label>
    <fieldset class="rounded-xl border border-slate-200 bg-slate-50/70 px-4 pb-2">
      <legend class="px-1 text-sm font-semibold text-slate-900">Ministry features</legend>
      <label v-if="canPin" class="flex items-start gap-3 py-3 text-sm">
        <input v-model="showInMainMenu" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span><span class="block font-medium text-slate-900">Show in main menu</span><span class="block text-xs text-slate-600">Pin this ministry in the sidebar.</span></span>
      </label>
      <label class="flex items-start gap-3 py-3 text-sm" :class="{ 'border-t border-slate-200': canPin }">
        <input v-model="addressMapEnabled" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span><span class="block font-medium text-slate-900">Address map</span><span class="block text-xs text-slate-600">Show approximate member locations to people who already have map access.</span></span>
      </label>
      <label class="flex items-start gap-3 border-t border-slate-200 py-3 text-sm">
        <input v-model="eventsEnabled" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span><span class="block font-medium text-slate-900">Events</span><span class="block text-xs text-slate-600">Show this ministry’s linked event series. Turning this off hides Events without deleting the series.</span></span>
      </label>
      <label class="flex items-start gap-3 border-t border-slate-200 py-3 text-sm">
        <input v-model="tasksEnabled" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span><span class="block font-medium text-slate-900">Tasks</span><span class="block text-xs text-slate-600">Show one task board for this ministry. Turning this off hides Ministry Tasks without deleting the cards.</span></span>
      </label>
      <label class="flex items-start gap-3 border-t border-slate-200 py-3 text-sm">
        <input v-model="rosterEnabled" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-sky-700" />
        <span><span class="block font-medium text-slate-900">Roster</span><span class="block text-xs text-slate-600">Schedule people or teams. Turning this off hides the roster without deleting assignments.</span></span>
      </label>
    </fieldset>
  </div>
</template>
