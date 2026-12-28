<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed, ref } from "vue";
import AvatarBadge from "@/components/AvatarBadge.vue";
import dayjs from "dayjs";
import Icon from "./AttendanceIcon.vue";
import {
  labels,
  streak,
  totals,
  attendanceRate,
  attendanceTotalLabel,
  attendanceOutstanding,
  type Meeting,
  type Member,
} from "./attendance";

const props = defineProps<{
  rows: Meeting[];
  busy: boolean;
  end: string;
  initialGroup: number;
  until: string;
  failed: boolean;
}>();
const emit = defineEmits<{ open: [meeting: Meeting]; older: [] }>();
const tabs = [
  ["Registers", "register"],
  ["Trends", "trend"],
  ["People", "people"],
] as const;
const tab = ref<string>("Registers");
const group = ref(props.initialGroup);
const filter = ref("All");
const query = ref("");
const member = ref<Member>();
const historyDialog = ref<HTMLDialogElement>();
const groups = computed(
  () =>
    new Map(
      props.rows.filter((m) => m.groupId).map((m) => [m.groupId!, m.groupName]),
    ),
);
const managed = computed(
  () =>
    new Map(
      props.rows
        .filter((m) => m.groupId && m.manage)
        .map((m) => [m.groupId!, m.groupName]),
    ),
);
const scoped = computed(() =>
  props.rows.filter((m) => !group.value || m.groupId === group.value),
);
const due = attendanceOutstanding;
const outstanding = computed(() => scoped.value.filter(due));
const next = computed(() => outstanding.value[0]);
const marked = computed(
  () => next.value?.draft?.marks.filter(Boolean).length || 0,
);
const reportGroup = ref(0);
const active = computed(() =>
  managed.value.has(group.value)
    ? group.value
    : reportGroup.value || managed.value.keys().next().value,
);
const history = computed(() =>
  props.rows.filter((m) => m.manage && m.groupId && m.groupId === active.value),
);
const reports = computed(() => history.value.filter((m) => m.published));
const preview = computed(() => reports.value.slice(0, 6).reverse());
const rate = computed(() => attendanceRate(reports.value));
const guests = computed(() =>
  reports.value.reduce(
    (sum, m) =>
      sum +
      m.published!.anonymous +
      m.published!.extra.filter((e) => !e.personId).length,
    0,
  ),
);
const showGroups = computed(() =>
  tab.value === "Registers"
    ? groups.value.size > 1 ||
      (groups.value.size === 1 && props.rows.some((m) => !m.groupId)) ||
      !!group.value
    : managed.value.size > 1,
);
function selectGroup(id: number) {
  group.value = id;
  if (id && managed.value.has(id)) reportGroup.value = id;
}
const date = (m: Meeting) => dayjs(m.date).locale(language.value).format("ddd, D MMM YYYY");
const time = (m: Meeting) => m.time?.slice(0, 5) || "All day";
const modes: Record<string, string> = {
  group: "Group register",
  both: "Names and headcount",
  room: "Headcount only",
  names: "Names only",
  off: "Church event",
};
const matches = computed(() =>
  scoped.value.filter((m) => {
    const term = query.value.trim().toLowerCase();
    return (
      [
        m.title,
        m.groupName,
        m.date,
        date(m),
        dayjs(m.date).locale(language.value).format("dddd D MMMM YYYY"),
        dayjs(m.date).format("DD/MM/YYYY"),
        modes[m.mode],
      ]
        .join(" ")
        .toLowerCase()
        .includes(term) &&
      (filter.value === "All" ||
        (filter.value === "To do"
          ? due(m)
          : filter.value === "Tracking off"
            ? m.mode === "off"
            : !!m.published))
    );
  }),
);
function state(m: Meeting) {
  if (m.mode === "off") return "Tracking off";
  if (m.draft) return m.published ? "Correcting" : "Draft";
  if (m.published) return attendanceTotalLabel(m.published, m.mode);
  return "To do";
}
const people = computed(() => {
  const list = new Map<
    number,
    { person: Member; entries: { meeting: Meeting; mark: number }[] }
  >();
  for (const meeting of reports.value)
    meeting.members?.forEach((person, index) => {
      if (!list.has(person.id)) list.set(person.id, { person, entries: [] });
      list
        .get(person.id)!
        .entries.push({ meeting, mark: meeting.published!.marks[index] ?? 0 });
    });
  return Array.from(list.values()).sort((a, b) =>
    a.person.name.localeCompare(b.person.name),
  );
});
const individual = computed(() =>
  people.value.find((p) => p.person.id === member.value?.id),
);
</script>
<template>
  <header class="spread title-row">
    <h1 tabindex="-1">{{ tr('Attendance') }}</h1>
    <select
      v-if="showGroups"
      class="field group-picker"
      :aria-label="tr('Group')"
      :value="tab === 'Registers' ? group : active"
      @change="selectGroup(Number(($event.target as HTMLSelectElement).value))"
    >
      <option v-if="tab === 'Registers'" :value="0">{{ tr('All meetings') }}</option>
      <option
        v-for="[id, name] in tab === 'Registers' ? groups : managed"
        :key="id"
        :value="id"
      >
        {{ name }}
      </option>
    </select>
  </header>
  <nav v-if="managed.size" class="sections" :aria-label="tr('Attendance')">
    <button
      v-for="[label, icon] in tabs"
      :key="label"
      :aria-current="tab === label ? 'page' : undefined"
      @click="tab = label"
    >
      <Icon :name="icon" />{{ tr(label) }}
    </button>
  </nav>
  <p v-if="busy && !rows.length" role="status" class="blank">
    {{ tr('Loading meetings…') }}
  </p>
  <template v-else-if="tab === 'Registers'">
    <div
      class="overview"
      :class="{ preview: preview.length && (!group || managed.has(group)) }"
    >
      <section v-if="next" class="spotlight">
        <svg
          viewBox="0 0 560 210"
          preserveAspectRatio="none"
          class="wave"
          aria-hidden="true"
        >
          <path
            v-for="n in 15"
            :key="n"
            :d="
              'M' +
              (110 + n * 13) +
              ' 240 Q ' +
              (265 + n * 7) +
              ' ' +
              (195 - n * 6) +
              ' ' +
              (340 + n * 9) +
              ' ' +
              (86 - n * 3) +
              ' T600 ' +
              (22 - n * 4)
            "
            fill="none"
            stroke="currentColor"
            stroke-width=".8"
          />
        </svg>
        <div class="spot-text">
          <div class="eyebrow">
            <Icon name="clock" />{{
              next.draft
                ? next.published
                  ? tr('Correction in progress')
                  : tr('Continue your draft')
                : tr('Ready to record')
            }}
          </div>
          <h2>{{ next.title }}</h2>
          <p v-if="next.groupName && next.title !== next.groupName">
            {{ next.groupName }}
          </p>
          <p class="inline-info">
            <Icon name="calendar" />{{ date(next) }} · {{ time(next) }}
          </p>
          <button class="action" @click="emit('open', next)">
            {{ next.draft ? tr('Continue') : tr('Take') }} {{ tr('attendance') }}
            <Icon name="arrow" />
          </button>
        </div>
        <div v-if="next.draft && next.members?.length" class="draft-progress">
          <svg viewBox="0 0 110 110" aria-hidden="true">
            <circle
              cx="55"
              cy="55"
              r="49"
              fill="none"
              stroke="#ffffff30"
              stroke-width="7"
            />
            <circle
              cx="55"
              cy="55"
              r="49"
              fill="none"
              stroke="#7fe3da"
              stroke-width="7"
              pathLength="100"
              :stroke-dasharray="(marked * 100) / next.members.length + ' 100'"
              transform="rotate(-90 55 55)"
              stroke-linecap="round"
            />
          </svg>
          <b>{{ marked }} {{ tr('of') }} {{ next.members.length }}</b> {{ tr('marked') }}
        </div>
      </section>
      <section v-else-if="!failed" class="card pad caught">
        <Icon name="tick" />
        <div>
          <h2>
            {{
              scoped.length
                ? tr('Attendance is up to date')
                : tr('No meetings in this period')
            }}
          </h2>
          <p>
            {{
              scoped.length
                ? tr('No outstanding registers for these dates.')
                : tr('Load earlier dates to find a past meeting.')
            }}
          </p>
        </div>
      </section>
      <section
        class="card pad snapshot"
        v-if="preview.length && (!group || managed.has(group))"
      >
        <h2>{{ tr('Group attendance') }}</h2>
        <div class="metric">
          <strong>{{ attendanceRate(preview).rate }}</strong
          ><span
            >{{ managed.get(active!) }}<br />{{ tr('Last') }} {{ preview.length }}
            {{ preview.length === 1 ? "report" : "reports" }}</span
          >
        </div>
        <div class="bars">
          <div
            v-for="m in preview"
            :key="m.key"
            :title="date(m) + ' · ' + attendanceRate([m]).rate"
          >
            <i
              :style="{
                height: m.members?.length ? attendanceRate([m]).rate : '0%',
              }"
            ></i
            ><span>{{ dayjs(m.date).locale(language).format("D MMM") }}</span>
          </div>
        </div>
      </section>
    </div>
    <div class="spread tools">
      <h2>{{ tr('Meetings') }}</h2>
      <div class="controls">
        <label class="field finder"
          ><Icon name="search" /><input
            v-model="query"
            type="search"
            :placeholder="tr('Search')"
            :aria-label="tr('Search meetings')"
        /></label>
        <select class="field" v-model="filter" :aria-label="tr('Meeting status')">
          <option value="All">{{ tr('All statuses') }}</option>
          <option value="To do">{{ tr('To do (') }}{{ outstanding.length }})</option>
          <option>Complete</option>
          <option>Tracking off</option>
        </select>
      </div>
    </div>
    <section class="card list" :aria-label="tr('Meetings')">
      <button
        class="item"
        v-for="m in matches"
        :key="m.key"
        @click="emit('open', m)"
      >
        <span class="calendar" aria-hidden="true"
          ><span>{{ dayjs(m.date).locale(language).format("MMM") }}</span
          >{{ dayjs(m.date).format("D") }}</span
        >
        <span class="grow"
          ><b>{{ m.title }}</b
          ><span class="sr-only">{{ date(m) }}</span
          ><small
            >{{
              dayjs(m.date).format(
                dayjs(m.date).year() === dayjs().year() ? "ddd" : "ddd, YYYY",
              )
            }}
            · {{ time(m)
            }}<template v-if="m.groupName !== m.title">
              · {{ m.groupName || modes[m.mode] }}</template
            ></small
          ></span
        >
        <span
          class="badge"
          :class="{ done: m.published && !m.draft, waiting: due(m) }"
          >{{ state(m) }}</span
        >
        <Icon name="next" />
      </button>
      <p v-if="!matches.length && !failed" class="blank">
        {{ tr('No matching meetings in this period.') }}
      </p>
    </section>
  </template>
  <template v-else>
    <div class="spread tools">
      <h2>{{ managed.get(active!) }}</h2>
      <small
        >{{ reports.length }} {{ tr('completed ·') }}
        {{ history.filter(due).length }} {{ tr('outstanding') }}</small
      >
    </div>
    <p v-if="!reports.length" class="card blank">
      {{ tr('Complete a group register to see attendance here.') }}
    </p>
    <template v-else-if="tab === 'Trends'">
      <section class="card pad metrics">
        <div>
          <small>{{ tr('Regular attendance') }}</small><strong>{{ rate.rate }}</strong
          ><small
            >{{ rate.present }} {{ tr('of') }} {{ rate.expected }} {{ tr('expected visits') }}</small
          >
        </div>
        <div>
          <small>{{ tr('Guest visits') }}</small><strong>{{ guests }}</strong
          ><small>{{ tr('Named and anonymous') }}</small>
        </div>
      </section>
      <section class="card list">
        <button
          v-for="m in reports"
          class="item"
          :key="m.key"
          @click="emit('open', m)"
        >
          <span class="grow"
            ><b>{{ date(m) }} · {{ time(m) }}</b
            ><small
              >{{ attendanceTotalLabel(m.published!, m.mode) }} ·
              {{ totals(m.published!, m.mode).first }}
              {{
                totals(m.published!, m.mode).first === 1
                  ? tr('first visit')
                  : tr('first visits')
              }}</small
            ></span
          >
          <span class="trend-meter"
            ><progress
              :value="attendanceRate([m]).present"
              :max="m.members?.length || 1"
            />{{ attendanceRate([m]).present }} /
            {{ m.members?.length }} {{ tr('regulars') }}</span
          ><Icon name="next" />
        </button>
      </section>
    </template>
    <section v-else class="card list">
      <p v-if="!people.length" class="blank">{{ tr('No regulars on these registers.') }}</p>
      <button
        v-for="{ person, entries } in people"
        :key="person.id"
        class="item"
        @click="
          member = person;
          historyDialog?.showModal();
        "
      >
        <AvatarBadge class="avatar" :name="person.name" :identity="person.personId ?? person.id" />
        <span class="grow"
          ><b>{{ person.name }}</b
          ><small
            >{{ entries.filter((e) => e.mark === 1).length }} {{ tr('of') }}
            {{ entries.length }} {{ tr('present') }}<template
              v-if="streak(history, person.id)"
            >
              · {{ streak(history, person.id) }} {{ tr('consecutive') }}
              {{
                streak(history, person.id) === 1 ? "absence" : "absences"
              }}</template
            ></small
          ></span
        >
        <span
          class="badge"
          :class="{
            done: entries[0]?.mark === 1,
            waiting: entries[0]?.mark === 2,
          }"
          >{{ tr(labels[entries[0]?.mark || 0]) }}</span
        ><Icon name="next" />
      </button>
    </section>
  </template>
  <div class="spread load-more">
    <small
      >{{ dayjs(end).subtract(89, "day").locale(language).format("D MMM YYYY") }} –
      {{ dayjs(until).locale(language).format("D MMM YYYY") }}</small
    ><button :disabled="busy" @click="emit('older')">
      {{ tr('Load previous 90 days') }}
    </button>
  </div>
  <dialog ref="historyDialog" aria-labelledby="history-name">
    <div class="spread">
      <h2 id="history-name">{{ member?.name }}</h2>
      <button
        :aria-label="tr('Close history')"
        class="icon-only"
        @click="historyDialog?.close()"
      >
        <Icon name="cross" />
      </button>
    </div>
    <button
      v-for="{ meeting, mark } in individual?.entries"
      :key="meeting.key"
      class="item"
      @click="
        historyDialog?.close();
        emit('open', meeting);
      "
    >
      <span class="grow"
        >{{ date(meeting)
        }}<small>{{ meeting.title }} · {{ time(meeting) }}</small></span
      >{{ tr(labels[mark]) }}<Icon name="next" />
    </button>
  </dialog>
</template>
