<script setup lang="ts">
import { tr } from '@/i18n'
import { isDefaultLink, type MinistryOption } from '@/utils/eventTypeMinistries'

const props = defineProps<{
  typeName: string
  ministries: MinistryOption[]
  modelValue: number[]
  defaultMinistryKeys?: string[]
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [number[]] }>()

function toggle(id: number, checked: boolean) {
  const next = checked ? [...new Set([...props.modelValue, id])] : props.modelValue.filter((item) => item !== id)
  emit('update:modelValue', next)
}

function isDefault(ministry: MinistryOption) {
  if (props.defaultMinistryKeys?.length) return Boolean(ministry.ministryType && props.defaultMinistryKeys.includes(ministry.ministryType))
  return isDefaultLink(props.typeName, ministry.ministryType)
}
</script>

<template>
  <fieldset class="space-y-2 rounded-lg border border-slate-200 p-3">
    <legend class="app-label px-1">{{ tr('Ministries') }}</legend>
    <p class="text-xs text-slate-600">{{ tr('A series of this type belongs to each linked ministry. Default links follow the ministry type, not the ministry name.') }}</p>
    <p v-if="!ministries.length" class="text-sm text-slate-600">{{ tr('No ministries yet.') }}</p>
    <label v-for="ministry in ministries" :key="ministry.id" class="flex items-start gap-2 text-sm text-slate-800">
      <input type="checkbox" class="mt-0.5 accent-sky-700" :checked="modelValue.includes(ministry.id)" :disabled="disabled"
        @change="toggle(ministry.id, ($event.target as HTMLInputElement).checked)" />
      <span>
        {{ ministry.name }}
        <span v-if="isDefault(ministry)" class="ml-1 text-xs text-sky-800">{{ tr('Default for this ministry type') }}</span>
      </span>
    </label>
  </fieldset>
</template>
