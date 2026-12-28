<script setup lang="ts">
import { languages, tr, languageError } from './index'
defineProps<{ modelValue: string; inherit?: boolean }>()
defineEmits<{ 'update:modelValue': [value: string] }>()
</script>
<template>
  <label class="inline-flex max-w-full items-center gap-2 text-sm font-medium text-slate-700">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5">
      <circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>
    </svg>
    <span class="sr-only">{{ tr('Language') }}</span>
    <select class="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" :value="modelValue"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
      <option v-if="inherit" value="">{{ tr('Use church default') }}</option>
      <option v-for="(name, code) in languages" :key="code" :value="code" :lang="code">{{ name }}</option>
      <option v-if="modelValue && modelValue.includes('-')" :value="modelValue">{{ modelValue }}</option>
    </select>
    <span v-if="languageError" role="alert">{{ tr('Could not load language. Try again.') }}</span>
  </label>
</template>
