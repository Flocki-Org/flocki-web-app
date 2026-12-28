<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import { onBeforeRouteLeave, useRoute } from "vue-router";
import { axios } from "@/axios";
import AvatarBadge from "@/components/AvatarBadge.vue";
import dayjs from "dayjs";
import {
  totals,
  attendanceTotalLabel,
  attendanceOutstanding,
  remaining,
  labels,
  type Meeting,
  type Member,
  type Register,
  type Entry,
} from "./attendance";
import AttendanceHome from "./AttendanceHome.vue";
import AttendanceSummary from "./AttendanceSummary.vue";
import Icon from "./AttendanceIcon.vue";
import "./attendance.css";

const route = useRoute();
const rows = ref<Meeting[]>([]),
  current = ref<Meeting>(),
  data = ref<Register>();
const search = ref(""),
  results = ref<Member[]>([]),
  visitor = ref(""),
  first = ref(false),
  replaceGuest = ref("no");
const dialog = ref<HTMLDialogElement>(),
  panel = ref(""),
  editing = ref(false),
  error = ref(""),
  busy = ref(false);
const undo = ref<number[]>(),
  subset = ref<number[]>(),
  reason = ref(""),
  confirmed = ref(false);
const dirty = ref(false),
  saving = ref(false);
const rosterSearch = ref("");
const heading = ref<HTMLElement>();
const headcount = ref<HTMLInputElement>();
const guestCount = ref(0),
  firstCount = ref(0);
const until = String(route.query.end || dayjs().format("YYYY-MM-DD"));
const end = ref(until);
const path = (m: Meeting) => "/attendance/" + m.key.replace(":", "/");
const date = computed(
  () =>
    dayjs(current.value?.date).locale(language.value).format("ddd, D MMM YYYY") +
    " · " +
    (current.value?.time?.slice(0, 5) || "All day"),
);
const stats = computed(() =>
  data.value && current.value
    ? totals(data.value, current.value.mode)
    : undefined,
);
const onlyUnmarked = computed(() => !!subset.value);
const roster = computed(
  () =>
    current.value?.members
      ?.map((person, i) => ({ person, i }))
      .filter(
        ({ person, i }) =>
          (!subset.value || subset.value.includes(i)) &&
          person.name
            .toLowerCase()
            .includes(rosterSearch.value.trim().toLowerCase()),
      ) || [],
);
const guestValid = computed(
  () =>
    [guestCount.value, firstCount.value].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 999999,
    ) && firstCount.value <= guestCount.value,
);
const saveState = computed(() =>
  saving.value
    ? "Saving…"
    : dirty.value
      ? "Unsaved changes"
      : !editing.value
        ? "Complete"
        : current.value?.draft
          ? "Draft saved"
          : current.value?.published
            ? "Correcting"
            : "Not started",
);
const failure = (e: unknown) => {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response
    ?.data?.detail;
  error.value =
    typeof detail === "string"
      ? detail
      : tr('Could not save or load attendance. Please retry.');
};
async function load(older = false) {
  busy.value = true;
  error.value = "";
  try {
    const date = older
      ? dayjs(end.value).subtract(90, "day").format("YYYY-MM-DD")
      : end.value;
    const res = await axios.get<Meeting[]>("/attendance", {
      params: { end: date },
    });
    rows.value = older ? [...rows.value, ...res.data] : res.data;
    end.value = date;
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
  }
}
onMounted(async () => {
  await load();
  const m = rows.value.find((m) => m.key === route.query.meeting);
  if (m) await open(m);
});
const originalIds = ref<number[]>([]);
function remember(m: Meeting) {
  originalIds.value = m.members?.map((p) => p.id) || [];
  const index = rows.value.findIndex((x) => x.key === m.key);
  if (index >= 0) rows.value[index] = m;
}
function sync(m: Meeting) {
  remember(m);
  current.value = { ...m, members: m.members?.slice() || [] };
  data.value = JSON.parse(
    JSON.stringify(
      m.draft ||
        m.published || {
          marks: m.members?.map(() => 0) || [],
          extra: [],
          anonymous: 0,
          first: 0,
          note: "",
          room: null,
        },
    ),
  );
  dirty.value = false;
}
function focusHeading() {
  window.scrollTo(0, 0);
  nextTick(() => heading.value?.focus({ preventScroll: true }));
}
let opener: HTMLElement | null = null;
let previousScroll = 0;
async function open(m: Meeting) {
  if (busy.value) return;
  if (!current.value) {
    opener = document.activeElement as HTMLElement;
    previousScroll = window.scrollY;
  }
  busy.value = true;
  error.value = "";
  try {
    const fresh = (await axios.get<Meeting>(path(m))).data;
    sync(fresh);
    editing.value = !fresh.published || !!(fresh.draft && fresh.manage);
    if (!fresh.manage && fresh.published) data.value = fresh.published;
    resetEditor();
    if (fresh.draft && stats.value?.unmarked) unmarked();
    focusHeading();
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
  }
}
function resetEditor() {
  undo.value = undefined;
  subset.value = undefined;
  rosterSearch.value = "";
  reason.value = "";
  confirmed.value = false;
}
function unmarked() {
  rosterSearch.value = "";
  subset.value = data.value?.marks.flatMap((v, i) => (v ? [] : [i]));
}
function jump() {
  unmarked();
  dialog.value?.close();
  focusHeading();
}
const invalidRoomInput = computed(
  () =>
    data.value?.room != null &&
    String(data.value.room) !== "" &&
    (!Number.isInteger(data.value.room) ||
      data.value.room < 0 ||
      data.value.room > 999999),
);
async function leave() {
  if (
    dirty.value &&
    !error.value &&
    !invalidRoomInput.value &&
    !headcount.value?.validity.badInput
  ) {
    await save("save");
    if (dirty.value) return;
  }
  if (!dirty.value || window.confirm(tr('Discard unsaved changes?'))) {
    clearTimeout(timer);
    current.value = undefined;
    dirty.value = false;
    error.value = "";
    nextTick(() => {
      window.scrollTo(0, previousScroll);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }
}
onBeforeRouteLeave(
  () => !dirty.value || window.confirm(tr('Discard unsaved changes?')),
);
let timer: ReturnType<typeof setTimeout>;
onUnmounted(() => clearTimeout(timer));
let revision = 0;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (
      !busy.value &&
      !saving.value &&
      !dialog.value?.open &&
      dirty.value &&
      !headcount.value?.validity.badInput
    )
      void save("save");
  }, 1000);
}
function changed() {
  dirty.value = true;
  confirmed.value = false;
  revision++;
  schedule();
}
function mark(i: number, n: number) {
  const r = data.value!;
  undo.value = r.marks.slice();
  r.marks[i] = r.marks[i] === n ? 0 : n;
  changed();
}
function bulk() {
  const r = data.value!;
  undo.value = r.marks.slice();
  r.marks = remaining(r.marks);
  changed();
}
function show(name: string) {
  if (!dirty.value) error.value = "";
  panel.value = name;
  search.value = "";
  results.value = [];
  visitor.value = "";
  first.value = false;
  replaceGuest.value = "no";
  guestCount.value = data.value?.anonymous || 0;
  firstCount.value = data.value?.first || 0;
  if (!dialog.value?.open) dialog.value?.showModal();
  nextTick(() => {
    const d = dialog.value;
    if (d) {
      d.scrollTop = 0;
      d.querySelector<HTMLElement>("[data-focus]")?.focus();
    }
  });
}
function applyGuests() {
  if (!data.value || !guestValid.value) return;
  data.value.anonymous = guestCount.value;
  data.value.first = firstCount.value;
  dialog.value?.close();
  changed();
}
function onClose() {
  search.value = "";
  if (dirty.value && !busy.value && !saving.value && !error.value) schedule();
}
async function save(action: string, helpers?: number[]) {
  const m = current.value;
  if (!m || busy.value || saving.value) return;
  clearTimeout(timer);
  if (action === "save" && invalidRoomInput.value) return;
  const requestRevision = revision;
  const draft = action === "save";
  if (draft) saving.value = true;
  else busy.value = true;
  error.value = "";
  const r = data.value!;
  const snapshot = r.extra.slice();
  try {
    const res = await axios.put<Meeting>(path(m), {
      version: m.version,
      action,
      register: {
        ...r,
        room: Number.isInteger(r.room) ? r.room : null,
        marks: r.marks.slice(),
        extra: snapshot,
      },
      originalIds: originalIds.value,
      memberIds: m.members?.map((p) => p.id) || [],
      helpers,
      reason: reason.value,
      confirmZero: confirmed.value,
    });
    if (attendanceOutstanding(m) !== attendanceOutstanding(res.data)) {
      window.dispatchEvent(new CustomEvent("flocki-navigation-count-changed", { detail: "attendance" }));
    }
    // An autosave may finish while the user is still marking or typing.
    if (draft && revision !== requestRevision) {
      remember(res.data);
      m.version = res.data.version;
      m.visitors = res.data.visitors;
      m.draft = res.data.draft;
      snapshot.forEach((entry, i) => {
        const id = res.data.draft?.extra[i]?.visitorId;
        if (id) entry.visitorId = id;
      });
      schedule();
    } else {
      sync(res.data);
      if (!draft) dialog.value?.close();
    }
    if (action === "complete" || action === "discard") {
      editing.value = false;
      resetEditor();
      focusHeading();
    }
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
    saving.value = false;
  }
}
const searching = ref(false);
watch(search, async (q, _, cleanup) => {
  results.value = [];
  searching.value = false;
  if (q.trim().length < 2 || !current.value) return;
  const url = path(current.value);
  let cancelled = false;
  searching.value = true;
  const id = setTimeout(async () => {
    try {
      const res = await axios.get(url + "/search", {
        params: { q, helpers: panel.value === "Helpers" },
      });
      if (!cancelled) results.value = res.data;
    } catch (e) {
      if (!cancelled && dialog.value?.open) failure(e);
    } finally {
      if (!cancelled) searching.value = false;
    }
  }, 200);
  cleanup(() => {
    cancelled = true;
    clearTimeout(id);
  });
});
const candidates = computed(() =>
  results.value.filter((p) =>
    panel.value === "Helpers"
      ? !current.value?.helpers.includes(p.id)
      : panel.value !== "Check group list" ||
        !current.value?.members?.some((x) => x.id === p.id),
  ),
);
const returning = computed(
  () =>
    current.value?.visitors
      ?.filter(
        (v) =>
          !v.personId &&
          !data.value?.extra.some((a) => a.visitorId === v.id) &&
          v.name.toLowerCase().includes(visitor.value.trim().toLowerCase()),
      )
      .slice(0, 5) || [],
);
function link(a: Entry) {
  if (!a.visitorId) return;
  linkId.value = a.visitorId;
  show("Convert to person");
  visitor.value = a.name;
  search.value = a.name;
}
function select(p: Member) {
  const m = current.value!;
  if (panel.value === "Helpers") return save("helpers", [...m.helpers, p.id]);
  if (panel.value === "Convert to person") return convert(p);
  if (panel.value === "Check group list") return adjust(p);
  add(p);
}
function adjust(p: Member) {
  const m = current.value!,
    r = data.value!;
  if (!m.manage || m.published || !m.members) return;
  const i = m.members.findIndex((x) => x.id === p.id);
  if (i < 0) {
    if (r.extra.some((a) => a.personId === p.id)) {
      error.value = tr('Remove this person from other attendees first.');
      return;
    }
    m.members.push(p);
    r.marks.push(0);
  } else {
    m.members.splice(i, 1);
    r.marks.splice(i, 1);
  }
  subset.value = undefined;
  undo.value = undefined;
  changed();
}
function add(person?: Member, previous?: Member) {
  const r = data.value!,
    m = current.value!;
  const idx = m.members?.findIndex((x) => x.id === person?.id) ?? -1;
  if (
    idx < 0 &&
    !person &&
    !previous &&
    visitor.value.trim() &&
    [...(m.visitors || []), ...r.extra].some(
      (v) => v.name.toLowerCase() === visitor.value.trim().toLowerCase(),
    ) &&
    !window.confirm(
      tr('This name already exists. Add a different visitor with the same name?'),
    )
  )
    return;
  if (idx >= 0) {
    if (replaceGuest.value !== "no" && r.marks[idx] !== 1) {
      r.anonymous--;
      if (replaceGuest.value === "first") r.first--;
    }
    undo.value = r.marks.slice();
    r.marks[idx] = 1;
    subset.value = undefined;
  } else {
    const name = person?.name || previous?.name || visitor.value.trim();
    if (!name) return;
    if (
      r.extra.some(
        (e) =>
          (person && e.personId === person.id) ||
          (previous && e.visitorId === previous.id),
      )
    ) {
      error.value = tr('Already on the register');
      return;
    }
    if (replaceGuest.value !== "no") {
      r.anonymous--;
      if (replaceGuest.value === "first") r.first--;
    }
    r.extra.push({
      name,
      personId: person?.id,
      visitorId: previous?.id,
      first:
        !person &&
        (replaceGuest.value === "first" || (!previous && first.value)),
    });
  }
  error.value = "";
  dialog.value?.close();
  changed();
}
const linkId = ref(0);
async function convert(person?: Member) {
  if (!current.value || busy.value) return;
  if (
    !window.confirm(
      person
        ? tr('Link visits to ') + person.name + "?"
        : tr('Create a People profile for ') +
            visitor.value +
            " and link these visits?",
    )
  )
    return;
  busy.value = true;
  try {
    await axios.post(path(current.value) + "/visitors/" + linkId.value, {
      name: visitor.value,
      personId: person?.id,
    });
    dialog.value?.close();
    busy.value = false;
    await open(current.value);
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
  }
}

function discard() {
  if (window.confirm(tr('Discard this correction and keep the completed report?')))
    void save("discard");
}
</script>
<template>
  <main class="app-page app-page-section attendance-page">
    <div class="canvas">
      <div class="alert spread" v-if="error" role="alert">
        {{ error }}
        <button v-if="dirty" :disabled="busy || saving" @click="save('save')">
          {{ tr('Retry save') }}
        </button>
        <button
          v-else-if="!current"
          :disabled="busy"
          @click="load(!!rows.length)"
        >
          {{ tr('Retry') }}
        </button>
        <button
          v-else
          :aria-label="tr('Dismiss')"
          class="icon-only"
          @click="error = ''"
        >
          <Icon name="cross" />
        </button>
      </div>
      <div v-show="!current">
        <AttendanceHome
          :rows="rows"
          :busy="busy"
          :initial-group="Number(route.query.group) || 0"
          :end="end"
          :until="until"
          :failed="!!error"
          @open="open"
          @older="load(true)"
        />
      </div>
      <template v-if="current && data && stats">
        <header class="meeting-head">
          <div class="spread">
            <button :disabled="busy || saving" @click="leave">
              {{ tr('← Attendance') }}
            </button>
            <div class="inline-info">
              <span
                role="status"
                v-if="current.mode !== 'off'"
                class="inline-info"
                :class="{
                  saved: !dirty && !saving && (!editing || current.draft),
                }"
              >
                <Icon
                  v-if="!dirty && !saving && (!editing || current.draft)"
                  name="tick"
                />{{ saveState }}</span
              >
              <button
                v-if="current.manage && current.mode !== 'off'"
                class="icon-only"
                :aria-label="tr('Meeting options')"
                :title="tr('Meeting options')"
                :disabled="busy"
                @click="show('Meeting options')"
              >
                <Icon name="more" />
              </button>
            </div>
          </div>
          <h1 ref="heading" tabindex="-1">{{ current.title }}</h1>
          <p class="inline-info">
            <Icon name="calendar" />{{ date
            }}<template
              v-if="current.groupName && current.groupName !== current.title"
            >
              · {{ current.groupName }}</template
            >
          </p>
        </header>
        <section v-if="current.mode === 'off'" class="card pad stack">
          <h2>{{ tr('Tracking off') }}</h2>
          <p>
            {{ tr('Enable attendance for this meeting only. Other dates will stay unchanged.') }}
          </p>
          <button
            v-if="current.manage"
            class="action"
            :disabled="busy"
            @click="save('enable')"
          >
            {{ tr('Enable attendance for this date') }}
          </button>
        </section>
        <section v-else-if="!editing" class="card pad report">
          <div class="spread">
            <h2>{{ tr('Meeting report') }}</h2>
            <button
              v-if="current.manage"
              :aria-label="tr('Correct attendance')"
              @click="
                editing = true;
                focusHeading();
              "
            >
              <Icon name="edit" />{{ tr('Correct') }}
            </button>
          </div>
          <AttendanceSummary
            :meeting="current"
            :register="data"
            @convert="link"
          />
        </section>
        <div class="editor" v-else :inert="busy">
          <div class="workspace">
            <div class="stack">
              <section class="card roster" v-if="current.mode === 'group'">
                <div class="spread roster-title">
                  <h2>
                    {{ tr('Regulars') }} <span>· {{ data.marks.length }}</span>
                  </h2>
                  <button v-if="onlyUnmarked" @click="subset = undefined">
                    {{ tr('See all') }} {{ data.marks.length }}
                  </button>
                  <button
                    v-else-if="
                      stats.unmarked && stats.unmarked < data.marks.length
                    "
                    @click="unmarked"
                  >
                    {{ stats.unmarked }} {{ tr('unmarked') }}
                  </button>
                </div>
                <label
                  v-if="data.marks.length > 15"
                  class="field finder name-filter"
                  ><Icon name="search" /><input
                    type="search"
                    v-model="rosterSearch"
                    :aria-label="tr('Find a regular')"
                    :placeholder="tr('Find a regular')"
                /></label>
                <div class="spread bulk" v-if="data.marks.length">
                  <span v-if="rosterSearch.trim()"
                    >{{ tr('Clear search to mark everyone else.') }}</span
                  >
                  <button v-else-if="stats.unmarked" @click="bulk">
                    <Icon name="tick" />{{ tr('Mark remaining') }}
                    {{ stats.unmarked }} {{ tr('present') }}
                  </button>
                  <span v-else class="inline-info saved"
                    ><Icon name="tick" />{{ tr('Everyone marked') }}</span
                  >
                  <button
                    v-if="undo"
                    @click="
                      data.marks = undo;
                      undo = undefined;
                      changed();
                    "
                  >
                    <Icon name="undo" />{{ tr('Undo') }}
                  </button>
                </div>
                <div class="matrix" role="table" :aria-label="tr('Group register')">
                  <div
                    v-if="roster.length"
                    role="row"
                    class="mark-row headings"
                  >
                    <span role="columnheader">{{ tr('Name') }}</span
                    ><span
                      role="columnheader"
                      v-for="label in labels.slice(1)"
                      :key="label"
                      >{{ tr(label) }}</span
                    >
                  </div>
                  <div
                    class="mark-row"
                    role="row"
                    v-for="{ person, i } in roster"
                    :key="person.id"
                  >
                    <div class="identity" role="rowheader">
                      <AvatarBadge class="avatar" :name="person.name" :identity="person.personId ?? person.id" /><b>{{ person.name }}</b>
                    </div>
                    <div v-for="n in [1, 2, 3]" role="cell" :key="n">
                      <button
                        :class="'mark mark-' + n"
                        :aria-label="person.name + ', ' + tr(labels[n])"
                        :aria-pressed="data.marks[i] === n"
                        @click="mark(i, n)"
                      >
                        <span
                          ><Icon
                            v-if="data.marks[i] === n"
                            :name="
                              n === 1 ? 'tick' : n === 2 ? 'cross' : 'apology'
                            "
                        /></span>
                      </button>
                    </div>
                  </div>
                </div>
                <p v-if="!roster.length" class="blank">
                  {{
                    !data.marks.length
                      ? tr('No regulars listed for this date.')
                      : rosterSearch
                        ? tr('No matching names.')
                        : tr('Everyone marked.')
                  }}
                  <button
                    v-if="
                      !data.marks.length && current.manage && !current.published
                    "
                    @click="show('Check group list')"
                  >
                    {{ tr('Check group list') }}
                  </button>
                </p>
              </section>
              <section
                class="card pad stack"
                v-if="['room', 'both'].includes(current.mode)"
              >
                <h2><label for="room-total">{{ tr('Everyone in the room') }}</label></h2>
                <p>
                  {{ tr('Include all') }}
                  {{
                    current.mode === "both" ? tr('named attendees and ') : ""
                  }}{{ tr('guests in this total.') }}
                </p>
                <input
                  id="room-total"
                  ref="headcount"
                  class="field"
                  type="number"
                  :placeholder="tr('Enter headcount')"
                  min="0"
                  max="999999"
                  inputmode="numeric"
                  v-model.number="data.room"
                  @input="changed"
                />
                <p
                  v-if="
                    !stats.roomValid &&
                    data.room != null &&
                    String(data.room) !== ''
                  "
                  role="alert"
                  class="alert"
                >
                  {{ tr('Enter a whole number from') }} {{ stats.minimum }} {{ tr('to 999,999.') }}
                </p>
                <div class="spread rule" v-if="current.mode === 'room'">
                  <div>
                    <b>{{ tr('Guests') }}</b
                    ><small
                      >{{ data.anonymous }} {{ tr('included ·') }} {{ data.first }} {{ tr('first time at church') }}</small
                    >
                  </div>
                  <button @click="show('Anonymous guests')">
                    {{ data.anonymous ? tr('Edit count') : tr('Count guests') }}
                  </button>
                </div>
              </section>
              <section
                class="card pad"
                v-if="
                  current.mode !== 'room' &&
                  (data.extra.length ||
                    data.anonymous ||
                    current.mode !== 'group')
                "
              >
                <h2>
                  {{
                    current.mode === "names"
                      ? tr('Named attendees')
                      : current.mode === "group"
                        ? tr('Other attendees')
                        : tr('Names and guests')
                  }}
                </h2>
                <p v-if="!data.extra.length && !data.anonymous" class="hint">
                  {{ tr('Use Add to record') }}
                  {{
                    current.mode === "names"
                      ? tr('people by name')
                      : tr('names or anonymous guests')
                  }}.
                </p>
                <div class="spread entry" v-for="(a, i) in data.extra" :key="i">
                  <div class="grow">
                    <b>{{ a.name }}</b
                    ><small>{{
                      a.personId
                        ? tr('In Flocki')
                        : a.first
                          ? tr('Named visitor · First visit')
                          : tr('Named visitor')
                    }}</small>
                  </div>
                  <button
                    v-if="
                      current.convert &&
                      a.visitorId &&
                      !dirty &&
                      !current.visitors?.find((v) => v.id === a.visitorId)
                        ?.personId
                    "
                    @click="link(a)"
                  >
                    {{ tr('Convert to person') }}
                  </button>
                  <button
                    class="icon-only"
                    :aria-label="tr('Remove ') + a.name"
                    @click="
                      data.extra.splice(i, 1);
                      changed();
                    "
                  >
                    <Icon name="cross" />
                  </button>
                </div>
                <div v-if="data.anonymous" class="spread entry">
                  <div>
                    {{ data.anonymous }} {{ tr('anonymous') }}
                    {{ data.anonymous === 1 ? "guest" : "guests"
                    }}<small>{{ data.first }} {{ tr('first time at church') }}</small>
                  </div>
                  <button @click="show('Anonymous guests')">{{ tr('Edit count') }}</button>
                </div>
              </section>
              <section class="card pad">
                <label for="meeting-note" class="inline-info"
                  ><Icon name="note" /><b>{{ tr('Meeting note') }}</b>
                  <small>{{ tr('Optional') }}</small></label
                >
                <textarea
                  class="field"
                  id="meeting-note"
                  maxlength="2000"
                  rows="3"
                  v-model="data.note"
                  @input="changed"
                ></textarea>
                <small>{{ tr('Included in the private meeting report.') }}</small>
              </section>
            </div>
            <aside class="side">
              <div class="live-panel">
                <h2>{{ tr('Attendance') }}</h2>
                <AttendanceSummary :meeting="current" :register="data" live />
              </div>
              <div class="actions">
                <button v-if="stats.unmarked" class="tally" @click="jump">
                  <b>{{ attendanceTotalLabel(data, current.mode) }}</b
                  ><span>{{ stats.unmarked }} {{ tr('unmarked ↑') }}</span>
                </button>
                <span v-else class="tally"
                  ><b>{{ attendanceTotalLabel(data, current.mode) }}</b></span
                >
                <button
                  v-if="current.mode !== 'room'"
                  class="add"
                  :aria-label="tr('Add attendee')"
                  @click="show('Add attendee')"
                >
                  <Icon name="add" />{{ tr('Add') }}<span>{{ tr('attendee') }}</span>
                </button>
                <button class="action" @click="show('Review')">
                  {{ tr('Review') }}<span>{{ tr('attendance') }}</span><Icon name="arrow" />
                </button>
              </div>
            </aside>
          </div>
        </div>
        <dialog ref="dialog" aria-labelledby="panel-title" @close="onClose">
          <div class="spread dialog-heading">
            <button
              v-if="
                [
                  'Named visitor',
                  'Already in Flocki',
                  'Anonymous guests',
                ].includes(panel) && current.mode !== 'room'
              "
              class="icon-only"
              :aria-label="tr('Back to add attendee')"
              @click="show('Add attendee')"
            >
              ←
            </button>
            <h2 id="panel-title" class="grow" tabindex="-1" data-focus>
              {{ panel }}
            </h2>
            <button
              class="icon-only"
              :aria-label="tr('Close')"
              @click="dialog?.close()"
            >
              <Icon name="cross" />
            </button>
          </div>
          <p v-if="error" role="alert" class="alert">{{ error }}</p>
          <fieldset :disabled="busy" class="stack">
            <template v-if="panel === 'Review'">
              <div>
                <b>{{ current.title }}</b
                ><small>{{ date }}</small>
              </div>
              <AttendanceSummary :meeting="current" :register="data" review />
              <button v-if="stats.unmarked" class="action" @click="jump">
                {{ tr('Show') }} {{ stats.unmarked }} {{ tr('unmarked') }}
              </button>
              <button
                v-else-if="!stats.roomValid"
                class="action"
                @click="
                  dialog?.close();
                  headcount?.focus();
                "
              >
                {{ tr('Check headcount · minimum') }} {{ stats.minimum }}
              </button>
              <template v-else>
                <label v-if="stats.total === 0" class="check"
                  ><input type="checkbox" v-model="confirmed" />{{ tr('Confirm nobody attended') }}</label
                >
                <label v-if="current.published"
                  >{{ tr('Reason for correction') }}<input
                    class="field"
                    maxlength="300"
                    v-model="reason"
                /></label>
                <button
                  class="action"
                  :disabled="
                    saving ||
                    !stats.valid ||
                    (!stats.total && !confirmed) ||
                    (!!current.published && !reason.trim())
                  "
                  @click="save('complete')"
                >
                  {{ busy ? tr('Submitting…') : tr('Complete attendance') }}
                </button>
              </template>
            </template>
            <div v-else-if="panel === 'Meeting options'">
              <button
                class="item"
                v-if="editing && !current.published && current.mode === 'group'"
                @click="show('Check group list')"
              >
                <Icon name="register" /><span class="grow"
                  >{{ tr('Check group list for this date') }}</span
                ><Icon name="next" />
              </button>
              <button
                class="item"
                :disabled="dirty || saving"
                @click="show('Helpers')"
              >
                <Icon name="people" /><span class="grow"
                  >{{ tr('Manage helpers') }}<small v-if="dirty || saving"
                    >{{ tr('Available when your draft is saved.') }}</small
                  ></span
                ><Icon name="next" />
              </button>
              <button
                class="item"
                :disabled="saving"
                v-if="editing && current.published"
                @click="discard"
              >
                {{ tr('Discard correction') }}
              </button>
            </div>
            <div v-else-if="panel === 'Add attendee'">
              <button
                class="item"
                v-for="option in current.mode === 'names'
                  ? ['Already in Flocki', 'Named visitor']
                  : ['Already in Flocki', 'Named visitor', 'Anonymous guests']"
                :key="option"
                @click="show(option)"
              >
                <Icon
                  :name="
                    option === 'Named visitor'
                      ? 'person'
                      : option === 'Anonymous guests'
                        ? 'people'
                        : 'search'
                  "
                />
                <span class="grow"
                  >{{ tr(option) }}<small>{{
                    option === "Named visitor"
                      ? tr('Find a returning visitor or enter a name.')
                      : option === "Anonymous guests"
                        ? tr('Count guests without adding names.')
                        : tr('Search for a person by name.')
                  }}</small></span
                ><Icon name="next" />
              </button>
            </div>
            <template v-else-if="panel === 'Anonymous guests'">
              <p>{{ tr('Count only guests whose names aren’t on this register.') }}</p>
              <div class="spread">
                <label for="guest-total">{{ tr('Guests') }}</label>
                <div class="stepper">
                  <button
                    :disabled="guestCount <= 0"
                    :aria-label="tr('Decrease anonymous guests')"
                    @click="guestCount--"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    id="guest-total"
                    min="0"
                    max="999999"
                    inputmode="numeric"
                    v-model.number="guestCount"
                  />
                  <button
                    :disabled="guestCount >= 999999"
                    :aria-label="tr('Increase anonymous guests')"
                    @click="guestCount++"
                  >
                    +
                  </button>
                </div>
              </div>
              <div class="spread">
                <label for="first-guests">{{ tr('Of these, first time at church') }}</label>
                <div class="stepper">
                  <button
                    :disabled="firstCount <= 0"
                    :aria-label="tr('Decrease first visits')"
                    @click="firstCount--"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    id="first-guests"
                    min="0"
                    :max="guestCount"
                    inputmode="numeric"
                    v-model.number="firstCount"
                  />
                  <button
                    :disabled="firstCount >= guestCount"
                    :aria-label="tr('Increase first visits')"
                    @click="firstCount++"
                  >
                    +
                  </button>
                </div>
              </div>
              <p class="alert" v-if="!guestValid">
                {{ tr('Use whole numbers. First visits cannot exceed the guest count.') }}
              </p>
              <p v-else class="info">
                {{
                  ["room", "both"].includes(current.mode)
                    ? tr('Include these guests in your room total.')
                    : tr('Total attended · ') +
                      (stats.minimum - data.anonymous + guestCount)
                }}
              </p>
              <button
                class="action"
                :disabled="!guestValid"
                @click="applyGuests"
              >
                {{ tr('Save guest count') }}
              </button>
            </template>
            <template v-else>
              <label
                v-if="
                  ['Named visitor', 'Already in Flocki'].includes(panel) &&
                  data.anonymous
                "
                >{{ tr('How should this person be counted?') }}
                <select class="field" v-model="replaceGuest">
                  <option value="no">{{ tr('Additional attendee') }}</option>
                  <option value="first" v-if="data.first">
                    {{ tr('Replace anonymous first visit') }}
                  </option>
                  <option value="other" v-if="data.anonymous > data.first">
                    {{ tr('Replace other anonymous guest') }}
                  </option>
                </select></label
              >
              <template v-if="panel === 'Named visitor'">
                <label
                  >{{ tr('Full name') }}<input
                    class="field"
                    maxlength="100"
                    v-model="visitor"
                    :placeholder="tr('Find or add a visitor')"
                /></label>
                <div v-if="returning.length">
                  <h3>{{ tr('Returning visitors') }}</h3>
                  <button
                    class="item"
                    v-for="p in returning"
                    :key="p.id"
                    @click="add(undefined, p)"
                  >
                    <span class="grow">{{ p.name }}</span
                    ><Icon name="add" />
                  </button>
                </div>
                <label v-if="replaceGuest === 'no'" class="check"
                  ><input type="checkbox" v-model="first" />{{ tr('First time at church') }}</label
                >
                <button
                  class="action"
                  :disabled="!visitor.trim()"
                  @click="add()"
                >
                  {{ tr('Add visitor') }}
                </button>
              </template>
              <template v-else>
                <p v-if="panel === 'Helpers'">
                  {{ tr('Helpers can record attendance for this date only.') }}
                </p>
                <p v-if="panel === 'Check group list'">
                  {{ tr('Add a missing regular or remove someone for this date only.') }}
                </p>
                <p v-if="panel === 'Convert to person'">
                  {{ tr('Link previous visits to an existing person or create a profile.') }}
                </p>
                <label
                  >{{ tr('Search Flocki by name') }}<input
                    type="search"
                    class="field"
                    v-model="search"
                    maxlength="80"
                    :placeholder="tr('Type at least two letters')"
                /></label>
                <small
                  role="status"
                  v-if="search.trim().length >= 2 && !candidates.length"
                  >{{ searching ? tr('Searching…') : tr('No matches found.') }}</small
                >
                <div v-if="candidates.length">
                  <button
                    class="item"
                    v-for="p in candidates"
                    :key="p.id"
                    @click="select(p)"
                  >
                    <span class="grow">{{ p.name }}</span
                    >{{
                      panel === "Helpers"
                        ? tr('Assign')
                        : panel === "Convert to person"
                          ? tr('Link')
                          : tr('Add')
                    }}
                  </button>
                </div>
                <div v-if="panel === 'Helpers'">
                  <button
                    class="item"
                    v-for="id in current.helpers"
                    :key="id"
                    @click="
                      save(
                        'helpers',
                        current.helpers.filter((x) => x !== id),
                      )
                    "
                  >
                    <span class="grow">{{
                      current.helperNames?.find((p) => p.id === id)?.name ||
                      tr('Helper #') + id
                    }}</span
                    >{{ tr('Remove') }}
                  </button>
                </div>
                <template v-if="panel === 'Check group list'">
                  <div>
                    <button
                      class="item"
                      v-for="p in current.members"
                      :key="p.id"
                      @click="adjust(p)"
                    >
                      <span class="grow">{{ p.name }}</span
                      >{{ tr('Remove') }}
                    </button>
                  </div>
                  <button class="action" @click="dialog?.close()">{{ tr('Done') }}</button>
                </template>
                <template v-if="panel === 'Convert to person'">
                  <label
                    >{{ tr('New visitor profile') }}<input
                      class="field"
                      maxlength="100"
                      v-model="visitor"
                  /></label>
                  <button
                    class="action"
                    :disabled="!visitor.trim() || searching"
                    @click="convert()"
                  >
                    {{ tr('Create and link') }}
                  </button>
                </template>
              </template>
            </template>
          </fieldset>
        </dialog>
      </template>
    </div>
  </main>
</template>
