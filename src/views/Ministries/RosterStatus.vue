<script setup lang="ts">
import { tr } from '@/i18n'
import InvitationAction from './InvitationAction.vue'
import { computed } from 'vue'
import type { Duty } from '@/api/rosters'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'

const props = defineProps<{ slot: Duty }>()
const replies = computed(() => props.slot.teamReplies ?? [])
const answered = computed(() => replies.value.filter(r => r.response).length)
const optional = computed(() => replies.value.filter(r => !r.response && r.responseExpected === false).length)
const expected = computed(() => replies.value.length - optional.value)
const declined = computed(() => replies.value.filter(r => r.response === 'declined').length)
</script>

<template>
  <template v-if="slot.state === 'published' && !slot.replyHidden">
    <ReplyBadge v-if="slot.personId" :response="slot.response" :expected="slot.responseExpected" />
    <InvitationAction v-if="slot.personId" :ministry="slot.departmentId" :assignment="slot.id" :person="slot.personId" :status="slot" />
    <details v-else-if="replies.length" class="text-xs text-slate-700">
      <summary class="cursor-pointer rounded-md bg-white px-2 py-1 font-semibold">
        <span v-if="expected" :class="{ 'text-amber-900': answered < expected }">{{ answered }}/{{ expected }} {{ tr('replied') }}</span>
        <span v-if="optional" class="text-slate-600">{{ expected ? ' · ' + optional + tr(' optional') : tr('Reply optional') }}</span>
        <span v-if="declined" class="text-rose-800"> · {{ declined }} {{ tr('declined') }}</span>
      </summary>
      <ul class="space-y-1 rounded-md bg-white p-2">
        <li v-for="(member, index) in replies" :key="index" class="flex flex-wrap items-center justify-between gap-2">
          {{ member.name }} <ReplyBadge :response="member.response" :expected="member.responseExpected" />
          <InvitationAction v-if="member.personId" :ministry="slot.departmentId" :assignment="slot.id" :person="member.personId" :status="member" />
        </li>
      </ul>
    </details>
  </template>
</template>
