<script setup lang="ts">
import InvitationAction from './InvitationAction.vue'
import { computed } from 'vue'
import type { Duty } from '@/api/rosters'
import { answerLabel, answerTone } from './rosterAnswers'

const props = defineProps<{ slot: Duty }>()
const replies = computed(() => props.slot.teamReplies ?? [])
const answered = computed(() => replies.value.filter(r => r.response).length)
const declined = computed(() => replies.value.filter(r => r.response === 'declined').length)
</script>

<template>
  <template v-if="slot.state === 'published' && !slot.replyHidden">
    <span v-if="slot.personId" class="rounded-md px-2 py-1 text-xs font-semibold" :class="answerTone(slot.response)">{{ answerLabel(slot.response) }}</span>
    <InvitationAction v-if="slot.personId" :ministry="slot.departmentId" :assignment="slot.id" :person="slot.personId" :status="slot" />
    <details v-else-if="replies.length" class="text-xs text-slate-700">
      <summary class="cursor-pointer rounded-md bg-white px-2 py-1 font-semibold">
        {{ answered }}/{{ replies.length }} replied<span v-if="declined" class="text-rose-800"> · {{ declined }} declined</span>
      </summary>
      <ul class="space-y-1 rounded-md bg-white p-2">
        <li v-for="(member, index) in replies" :key="index" class="flex flex-wrap items-center justify-between gap-2">
          {{ member.name }} <span class="rounded px-2 py-1" :class="answerTone(member.response)">{{ answerLabel(member.response) }}</span>
          <InvitationAction v-if="member.personId" :ministry="slot.departmentId" :assignment="slot.id" :person="member.personId" :status="member" />
        </li>
      </ul>
    </details>
  </template>
</template>
