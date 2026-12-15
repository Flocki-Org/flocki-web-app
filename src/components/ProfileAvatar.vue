<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { accessIdentity } from '@/accessSession'
import { axios } from '@/axios'
import { loadProfileAvatar } from '@/profileAvatarCache'

const url = ref('')
const initials = computed(() => {
  const user = accessIdentity.value?.user
  return [user?.firstName, user?.lastName]
    .map(name => Array.from(name?.trim() || '')[0] || '').join('').toUpperCase() || '·'
})

const photo = computed(() => {
  const identity = accessIdentity.value
  if (!identity?.avatarVersion) return null
  return {
    key: identity.avatarCacheScope || null,
    version: identity.avatarVersion,
    userId: identity.user.id,
  }
})

watch(() => photo.value ? JSON.stringify(photo.value) : null,
  async (_identity, _previous, cleanup) => {
    let urlForRequest = ''
    const controller = new AbortController()
    cleanup(() => {
      controller.abort()
      if (urlForRequest) URL.revokeObjectURL(urlForRequest)
    })
    url.value = ''
    if (!photo.value) return
    try {
      const data = await loadProfileAvatar(photo.value.key, signal =>
        axios.get<Blob>('/auth/me/avatar', { responseType: 'blob', signal }).then(response => response.data))
      if (!controller.signal.aborted) {
        if (typeof data === 'string') {
          url.value = data
        } else {
          urlForRequest = URL.createObjectURL(data)
          url.value = urlForRequest
        }
      }
    } catch { /* Initials stay visible if the photo is unavailable. */ }
  }, { immediate: true })
</script>

<template>
  <span class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sky-100 font-semibold text-sky-800" aria-hidden="true">
    <img v-if="url" :src="url" alt="" class="h-full w-full object-cover">
    <span v-else>{{ initials }}</span>
  </span>
</template>
