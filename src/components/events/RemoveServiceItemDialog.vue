<script setup lang="ts">
import { tr } from '@/i18n'
import { ref } from 'vue'

defineProps<{ itemName: string; concurrentSongs: number; busy?: boolean }>()
const emit = defineEmits<{ confirm: []; close: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
defineExpose({
  show: () => { if (!dialog.value?.open) dialog.value?.showModal() },
  close: () => dialog.value?.close(),
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="remove-service-item-title" aria-describedby="remove-service-item-detail"
    class="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl backdrop:bg-slate-900/55"
    @close="emit('close')">
    <h2 id="remove-service-item-title" class="text-lg font-semibold text-slate-900">{{ tr('Remove this item?') }}</h2>
    <div id="remove-service-item-detail" class="mt-2 space-y-2 break-words text-sm text-slate-700">
      <p><strong>{{ itemName }}</strong> {{ tr('will be removed from the running order.') }}</p>
      <p v-if="concurrentSongs === 1">{{ tr('The song scheduled during it will stay in the plan and get its own time slot.') }}</p>
      <p v-else-if="concurrentSongs > 1">{{ tr('The songs scheduled during it will stay in the plan and get their own time slots.') }}</p>
    </div>
    <div class="mt-5 flex flex-wrap justify-end gap-2">
      <button type="button" class="app-link-btn" autofocus @click="dialog?.close()">{{ tr('Cancel') }}</button>
      <button type="button" class="app-danger-btn" :disabled="busy" @click="emit('confirm')">{{ tr('Remove item') }}</button>
    </div>
  </dialog>
</template>
