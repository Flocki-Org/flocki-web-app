<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { axios } from '@/axios'

const props = defineProps<{ personId: number }>()
const excluded = ref<boolean | null>(null)
const busy = ref(false)
const message = ref('')
const path = `/people/${props.personId}/map-preference`
async function read() {
  message.value = ''
  try { excluded.value = (await axios.get(path)).data.excluded }
  catch { message.value = 'Could not load map sharing.' }
}
async function change(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.checked
  const previous = excluded.value
  excluded.value = next
  message.value = 'Saving…'
  busy.value = true
  try {
    excluded.value = (await axios.put(path, { excluded: next })).data.excluded
    message.value = 'Map sharing saved.'
  } catch { excluded.value = previous; message.value = 'Could not save map sharing.' }
  finally { busy.value = false }
}
onMounted(read)
</script>
<template>
  <div class="app-panel-pad border-t py-4">
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" :checked="excluded === true" :disabled="busy || excluded === null" @change="change">Exclude from all member maps</label>
    <p v-if="message" class="mt-2 text-sm" role="status">{{ message }} <button v-if="excluded === null" class="app-link-btn" @click="read">Retry</button></p>
  </div>
</template>
