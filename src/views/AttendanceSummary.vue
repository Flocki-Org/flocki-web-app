<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from "vue";
import {
  totals,
  labels,
  type Meeting,
  type Register,
  type Entry,
} from "./attendance";
import Icon from "./AttendanceIcon.vue";
const props = defineProps<{
  meeting: Meeting;
  register: Register;
  live?: boolean;
  review?: boolean;
}>();
defineEmits<{ convert: [visitor: Entry] }>();
const stats = computed(() => totals(props.register, props.meeting.mode));
const category = computed(() =>
  props.meeting.groupId ? "Others in Flocki" : "People in Flocki",
);
const names = (mark: number) =>
  props.meeting.members
    ?.filter((_, i) => props.register.marks[i] === mark)
    .map((p) => p.name) || [];
</script>
<template>
  <div class="summary" :class="{ live }">
    <section class="numbers">
      <div v-if="live && meeting.groupId" class="distribution">
        <div class="spread">
          <b
            >{{ register.marks.length - stats.unmarked }} {{ tr('of') }}
            {{ register.marks.length }} {{ tr('marked') }}</b
          ><span>{{ stats.unmarked }} {{ tr('unmarked') }}</span>
        </div>
        <div class="track">
          <i
            v-for="(value, i) in [stats.present, stats.absent, stats.apologies]"
            :key="i"
            :style="{
              width: (100 * value) / (register.marks.length || 1) + '%',
            }"
          />
        </div>
      </div>
      <div v-if="!live" class="total spread">
        {{ tr('Total attended') }}<strong>{{ stats.total ?? "—" }}</strong>
      </div>
      <dl>
        <template v-if="meeting.groupId">
          <div class="spread">
            <dt :class="{ dot: live }">{{ tr('Regulars') }}{{ live ? tr(' present') : "" }}</dt>
            <dd>{{ stats.present }}</dd>
          </div>
          <template v-if="live">
            <div class="spread">
              <dt class="dot red">{{ tr('Absent') }}</dt>
              <dd>{{ stats.absent }}</dd>
            </div>
            <div class="spread">
              <dt class="dot amber">{{ tr('Apologies') }}</dt>
              <dd>{{ stats.apologies }}</dd>
            </div>
          </template>
        </template>
        <div
          v-if="meeting.mode !== 'room'"
          class="spread"
          :class="{ rule: meeting.groupId && live }"
        >
          <dt>{{ category }}</dt>
          <dd>{{ stats.known }}</dd>
        </div>
        <div v-if="meeting.mode !== 'room'" class="spread">
          <dt>{{ tr('Named visitors') }}</dt>
          <dd>{{ stats.named }}</dd>
        </div>
        <div v-if="meeting.mode !== 'names'" class="spread">
          <dt>{{ tr('Anonymous guests') }}</dt>
          <dd>{{ register.anonymous }}</dd>
        </div>
        <div
          v-if="['room', 'both'].includes(meeting.mode) && stats.roomValid"
          class="spread"
        >
          <dt>{{ tr('Other unnamed attendees') }}</dt>
          <dd>{{ Math.max(0, register.room - stats.minimum) }}</dd>
        </div>
      </dl>
      <p v-if="!live || stats.first" class="info">
        {{ tr('First time at church ·') }} {{ stats.first }} {{ tr('of') }}
        {{ stats.named + register.anonymous }}
        {{ stats.named + register.anonymous === 1 ? "guest" : "guests"
        }}<br v-if="!live" /><span v-if="!live"
          >{{ tr('Already included in the total.') }}</span
        >
      </p>
      <div v-if="live" class="total spread">
        {{ tr('Total attended') }}<strong>{{ stats.total ?? "—" }}</strong>
      </div>
      <div v-else-if="meeting.groupId" class="rule">
        <div class="spread">
          <b>{{ tr('Group attendance') }}</b
          ><b v-if="register.marks.length"
            >{{ Math.round((stats.present * 100) / register.marks.length) }}%</b
          >
        </div>
        <small
          >{{ stats.present }} {{ tr('of') }} {{ register.marks.length }} {{ tr('present ·') }}
          {{ stats.absent }} {{ tr('absent ·') }} {{ stats.apologies }}
          {{ stats.apologies === 1 ? "apology" : "apologies"
          }}<template v-if="stats.unmarked">
            · {{ stats.unmarked }} {{ tr('unmarked') }}</template
          ></small
        >
      </div>
    </section>
    <section v-if="!live" class="details">
      <template v-if="meeting.groupId">
        <div v-for="n in review ? [2, 3] : [2, 3, 1]" :key="n">
          <h3>{{ labels[n] }} · {{ names(n).length }}</h3>
          <p v-if="names(n).length">{{ names(n).join(", ") }}</p>
        </div>
      </template>
      <div v-if="stats.known">
        <h3>{{ category }} · {{ stats.known }}</h3>
        <p>
          {{
            register.extra
              .filter((e) => e.personId)
              .map((e) => e.name)
              .join(", ")
          }}
        </p>
      </div>
      <div v-if="stats.named">
        <h3>{{ tr('Named visitors ·') }} {{ stats.named }}</h3>
        <div
          v-for="(entry, i) in register.extra.filter((e) => !e.personId)"
          :key="i"
          class="spread"
        >
          <span>{{ entry.name }}{{ entry.first ? tr(' · First visit') : "" }}</span>
          <button
            v-if="
              !review &&
              meeting.convert &&
              entry.visitorId &&
              !meeting.visitors?.find((v) => v.id === entry.visitorId)?.personId
            "
            @click="$emit('convert', entry)"
          >
            {{ tr('Convert to person') }}
          </button>
        </div>
      </div>
      <div>
        <h3 class="inline-info"><Icon name="note" /> {{ tr('Meeting note') }}</h3>
        <p class="note-text">{{ register.note || tr('No note added.') }}</p>
      </div>
    </section>
  </div>
</template>
