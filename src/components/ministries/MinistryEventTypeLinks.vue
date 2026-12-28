<script setup lang="ts">
import { tr } from '@/i18n'
import type { EventType } from '@/api/events'
import { isDefaultLink } from '@/utils/eventTypeMinistries'

const props = defineProps<{
  ministryType?: string | null
  types: EventType[]
  modelValue: number[]
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [number[]] }>()

function toggle(id: number, checked: boolean) {
  const next = checked ? [...new Set([...props.modelValue, id])] : props.modelValue.filter((item) => item !== id)
  emit('update:modelValue', next)
}
</script>

<template>
  <fieldset class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 pb-3 pt-2">
    <legend class="px-1 text-sm font-semibold text-slate-900">{{ tr('Linked event types') }}</legend>
    <p class="text-xs text-slate-600">{{ tr('Series of these types appear on this ministry. Defaults are set by ministry type and can be changed.') }}</p>
    <p v-if="!types.length" class="text-sm text-slate-600">{{ tr('No event types yet.') }}</p>
    <label v-for="type in types" :key="type.id" class="flex items-start gap-2 py-1 text-sm text-slate-800">
      <input type="checkbox" class="mt-0.5 accent-sky-700" :checked="modelValue.includes(type.id)" :disabled="disabled"
        @change="toggle(type.id, ($event.target as HTMLInputElement).checked)" />
      <span>
        {{ type.name }}
        <span v-if="type.defaultMinistryKeys?.includes(ministryType || '') || isDefaultLink(type.name, ministryType)" class="ml-1 text-xs text-sky-800">{{ tr('Default link') }}</span>
      </span>
    </label>
  </fieldset>
</template>
