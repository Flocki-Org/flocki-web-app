<script setup lang="ts">
import { ref, watch } from 'vue'
import { fetchAppImage, releaseAppImage } from '@/imageCache'

const props = defineProps<{ src: string; alt?: string }>()
const emit = defineEmits<{ error: [] }>()
const shown = ref('')
const failed = ref(false)

watch(() => props.src, async (url, _, cleanup) => {
  failed.value = false
  shown.value = ''
  if (!url) return
  const controller = new AbortController()
  let objectUrl = ''
  cleanup(() => { controller.abort(); releaseAppImage(objectUrl) })
  try {
    objectUrl = await fetchAppImage(url, controller.signal)
    if (controller.signal.aborted) releaseAppImage(objectUrl)
    else shown.value = objectUrl
  } catch {
    if (!controller.signal.aborted) onError()
  }
}, { immediate: true })

const blank = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const onError = () => {
  if (failed.value) return
  failed.value = true
  shown.value = ''
  emit('error')
}
</script>

<template>
  <img
    :src="shown || blank"
    :alt="alt || ''"
    :class="{ invisible: !shown || failed }"
    @error="onError"
  >
</template>
