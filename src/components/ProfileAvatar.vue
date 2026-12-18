<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import { accessIdentity } from '@/accessSession'
import { axios } from '@/axios'
import { loadProfileAvatar } from '@/profileAvatarCache'

const url = ref('')
const name = computed(() => {
  const identity = accessIdentity.value
  return [identity?.person?.firstName ?? identity?.user.firstName,
    identity?.person?.lastName ?? identity?.user.lastName].filter(Boolean).join(' ')
})
const identityKey = computed(() => {
  const identity = accessIdentity.value
  return identity?.person?.id ?? identity?.user.personId ?? (identity ? `account:${identity.user.id}` : null)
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
  <AvatarBadge :name="name" :identity="identityKey">
    <img v-if="url" :src="url" alt="" class="absolute inset-0 h-full w-full object-cover" @error="url = ''">
  </AvatarBadge>
</template>
