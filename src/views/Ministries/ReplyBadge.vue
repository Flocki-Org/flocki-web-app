<script setup lang="ts">
import { tr } from '@/i18n'
import { answerLabel, answerTone } from './rosterAnswers'

defineProps<{ response?: string | null; expected?: boolean | null }>()
</script>

<template>
  <span v-if="!response && expected === false"
    class="inline-block rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600"
    :title="tr('No active Flocki account. They can still reply by email, Slack, or Telegram.')">
    {{ tr('No active Flocki account · Reply optional') }}
  </span>
  <span v-else class="inline-block rounded-md px-2 py-1 text-xs font-semibold" :class="answerTone(response)">
    {{ answerLabel(response) }}
  </span>
</template>
