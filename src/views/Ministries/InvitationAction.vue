<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref } from 'vue'
import { axios } from '@/axios'
import type { Delivery } from '@/api/rosters'
const props = defineProps<{
  ministry: number | string
  assignment: number
  person: number
  status: Delivery & { response?: string | null }
}>()
const sending = ref(false)
const queued = ref(false)
const error = ref('')
const failed = computed(() => ['blocked', 'failed', 'obsolete'].includes(props.status.delivery || ''))
async function remind() {
  if (sending.value || queued.value) return
  sending.value = true
  error.value = ''
  try {
    await axios.post(
      '/ministry-rosters/' + props.ministry + '/assignments/' + props.assignment + '/remind/' + props.person,
    )
    queued.value = true
  } catch (e) {
    const detail = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value = typeof detail === 'string' ? detail : tr('Could not queue this invitation. Try again.')
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <span v-if="status.unavailable && status.response !== 'declined'" class="font-medium text-amber-900"
    >{{ tr('Unavailable') }}</span
  >
  <span v-else-if="status.responseExpected !== false && !status.response && status.delivery" class="flex flex-wrap items-center gap-2 text-xs">
    <span v-if="queued || status.delivery === 'pending'" role="status">{{ tr('Invitation queued') }}</span>
    <template v-else>
      <span v-if="failed" class="text-rose-800">{{ tr('Not delivered · check contact details and preferences') }}</span>
      <button
        type="button"
        class="min-h-9 font-semibold text-sky-800 underline underline-offset-2"
        :disabled="sending"
        @click="remind"
      >
        {{
          sending
            ? tr('Queuing…')
            : failed
              ? tr('Retry invitation')
              : status.delivery === 'unsent'
                ? tr('Send invitation')
                : tr('Send reminder')
        }}
      </button>
    </template>
    <span v-if="error" role="alert" class="text-rose-800">{{ error }}</span>
  </span>
</template>
