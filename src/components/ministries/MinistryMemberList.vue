<script setup lang="ts">
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'

export interface MinistryMember {
  personId: number
  firstName?: string
  lastName?: string
  role?: string | null
  profileImage?: { id?: number | string | null } | null
  externalImageUrl?: string | null
}

defineProps<{ members: MinistryMember[]; profileLinks?: boolean }>()
function name(person: MinistryMember) {
  return [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Unnamed member'
}
function initials(person: MinistryMember) {
  return [person.firstName, person.lastName].map(value => Array.from(value?.trim() ?? '')[0]).filter(Boolean).join('').toUpperCase() || '—'
}
</script>
<template>
  <ul class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
    <li v-for="person in members" :key="person.personId" class="min-w-0 border-b border-slate-100 py-2.5">
      <component :is="profileLinks ? UserProfilePopup : 'div'" v-bind="profileLinks ? { person: { ...person, id: person.personId } } : {}" class="min-w-0">
        <span class="flex min-w-0 items-center gap-2.5">
          <PersonAvatar v-if="person.profileImage?.id || person.externalImageUrl" :person="person" />
          <span v-else class="grid size-8 shrink-0 place-items-center rounded-full bg-sky-50 text-[11px] font-semibold text-sky-800" aria-hidden="true">{{ initials(person) }}</span>
          <span class="min-w-0">
            <span class="block break-words text-sm font-medium text-slate-900">{{ name(person) }}</span>
            <span v-if="person.role" class="block break-words text-xs text-slate-600">{{ person.role }}</span>
          </span>
        </span>
      </component>
    </li>
  </ul>
</template>
