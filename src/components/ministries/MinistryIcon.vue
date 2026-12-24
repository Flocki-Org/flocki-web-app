<script setup lang="ts">
import { computed } from 'vue'
import { defaultMinistryPath, effectiveMinistryIcon, ministryIcon } from '@/utils/ministryIcons'

const props = defineProps<{ icon?: string | null; ministryType?: string | null }>()
const selected = computed(() => ministryIcon(effectiveMinistryIcon(props.icon, props.ministryType)))
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path v-if="selected" :d="selected.path" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
    <path v-else :d="defaultMinistryPath" fill="currentColor" />
  </svg>
</template>
