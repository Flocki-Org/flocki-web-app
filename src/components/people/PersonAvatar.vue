<script setup lang="ts">
import { computed } from 'vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import CachedImage from '@/components/CachedImage.vue'
import { getPersonImageUrl } from '@/imageUtils'

const props = withDefaults(defineProps<{
  person?: {
    id?: number | string | null
    personId?: number | string | null
    name?: string | null
    firstName?: string | null
    preferredName?: string | null
    lastName?: string | null
    profileImage?: { id?: number | string | null } | null
    externalImageUrl?: string | null
  } | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
}>(), { size: 'sm' })

const emit = defineEmits<{ error: [] }>()
const name = computed(() => {
  const person = props.person
  return person?.name?.trim() || [person?.preferredName?.trim() || person?.firstName, person?.lastName].filter(Boolean).join(' ')
})
const src = computed(() => getPersonImageUrl(props.person))
const box = computed(() => ({
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-xl',
}[props.size]))
</script>

<template>
  <AvatarBadge :name="name" :identity="person?.personId ?? person?.id" :class="box">
    <CachedImage
      v-if="src"
      class="absolute inset-0 h-full w-full object-cover"
      :src="src"
      alt=""
      @error="emit('error')"
    />
  </AvatarBadge>
</template>
