<script setup lang="ts">
import { tr } from '@/i18n'
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import { useId } from 'vue'

const start = defineModel<string>('start', { required: true })
const end = defineModel<string>('end', { required: true })
defineProps<{ legend?: string }>()

const inputId = useId()
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 text-sm font-semibold text-slate-800">{{ legend || tr('Date range') }}</legend>
    <div class="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <div class="min-w-0">
        <label :for="inputId + '-from'" class="mb-1 block text-sm text-slate-600">{{ tr('From') }}</label>
        <DatePickerField :id="inputId + '-from'" v-model="start" />
      </div>
      <div class="min-w-0">
        <label :for="inputId + '-to'" class="mb-1 block text-sm text-slate-600">{{ tr('To') }}</label>
        <DatePickerField :id="inputId + '-to'" v-model="end" />
      </div>
    </div>
  </fieldset>
</template>
