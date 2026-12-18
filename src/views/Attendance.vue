<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import { onBeforeRouteLeave, useRoute } from "vue-router";
import { axios } from "@/axios";
import dayjs from "dayjs";
import {
  totals,
  remaining,
  streak,
  type Meeting,
  type Member,
  type Register,
} from "./attendance";

const scrollTopPage = () => window.scrollTo(0, 0);
const route = useRoute();
const rows = ref<Meeting[]>([]),
  current = ref<Meeting>(),
  data = ref<Register>();
const tab = ref("Registers"),
  filter = ref("All"),
  query = ref(""),
  group = ref(Number(route.query.group) || 0);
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
const labels = ["Unmarked", "Present", "Absent", "Apologies"];
const stats = computed(() =>
  data.value && current.value
    ? totals(data.value, current.value.mode)
    : undefined,
);
const groups = computed(
  () =>
    new Map(
      rows.value
        .filter((m) => m.groupId && m.manage)
        .map((m) => [m.groupId!, m.groupName]),
    ),
);
const activeGroup = computed(
  () => group.value || groups.value.keys().next().value,
);
const scoped = computed(() =>
  rows.value.filter((m) => !group.value || m.groupId === group.value),
);
const history = computed(() =>
  rows.value.filter(
    (m) => m.manage && m.groupId && m.groupId === activeGroup.value,
  ),
);
const reports = computed(() => history.value.filter((m) => m.published));
const people = computed(() =>
  Array.from(
    new Map(
      reports.value.flatMap((m) => m.members || []).map((p) => [p.id, p]),
    ).values(),
  ),
);
const due = (m: Meeting) => m.mode !== "off" && (!m.published || m.draft);
const matches = computed(() =>
  scoped.value.filter(
    (m) =>
      (m.title + " " + m.date + " " + (m.groupName || ""))
        .toLowerCase()
        .includes(query.value.toLowerCase()) &&
      (filter.value === "All" ||
        (filter.value === "To do"
          ? due(m)
          : filter.value === "Tracking off"
            ? m.mode === "off"
            : m.published)),
  ),
);
const dirty = ref(false);
const path = (m: Meeting) => "/attendance/" + m.key.replace(":", "/");
const date = (m: Meeting) =>
  dayjs(m.date).format("ddd, D MMM YYYY") +
  " · " +
  (m.time?.slice(0, 5) || "All day");
const end = ref(String(route.query.end || dayjs().format("YYYY-MM-DD")));
const failure = (e: any) =>
  (error.value =
    typeof e.response?.data?.detail === "string"
      ? e.response.data.detail
      : "Could not save or load attendance. Please retry.");
async function load(older = false) {
  busy.value = true;
  error.value = "";
  try {
    const until = older
      ? dayjs(end.value).subtract(90, "day").format("YYYY-MM-DD")
      : end.value;
    const res = await axios.get<Meeting[]>("/attendance", {
      params: { end: until },
    });
    rows.value = older ? [...rows.value, ...res.data] : res.data;
    end.value = until;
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
function sync(m: Meeting) {
  originalIds.value = m.members?.map((p) => p.id) || [];
  current.value = m;
  const i = rows.value.findIndex((x) => x.key === m.key);
  if (i >= 0) rows.value[i] = m;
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
async function open(m: Meeting) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const fresh = (await axios.get<Meeting>(path(m))).data;
    sync(fresh);
    editing.value = !fresh.published || !!(fresh.draft && fresh.manage);
    if (!fresh.manage && fresh.published) data.value = fresh.published;
    undo.value = undefined;
    subset.value = undefined;
    reason.value = "";
    confirmed.value = false;
    if (fresh.draft && stats.value?.unmarked) unmarked();
    window.scrollTo(0, 0);
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
  }
}
function unmarked() {
  subset.value = data.value?.marks.flatMap((v, i) => (v ? [] : [i]));
}
function leave() {
  if (!dirty.value || window.confirm("Discard unsaved changes?")) {
    clearTimeout(timer);
    current.value = undefined;
    dirty.value = false;
    error.value = "";
  }
}
onBeforeRouteLeave(
  () => !dirty.value || window.confirm("Discard unsaved changes?"),
);
let timer: ReturnType<typeof setTimeout>;
onUnmounted(() => clearTimeout(timer));
function changed() {
  dirty.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!busy.value && !dialog.value?.open && dirty.value) void save("save");
  }, 1000);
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
  panel.value = name;
  search.value = "";
  results.value = [];
  visitor.value = "";
  first.value = false;
  replaceGuest.value = "no";
  error.value = "";
  dialog.value?.showModal();
}
async function save(action: string, helpers?: number[]) {
  const m = current.value;
  if (!m || busy.value) return;
  clearTimeout(timer);
  if (data.value) {
    if (!Number.isFinite(data.value.room)) data.value.room = null;
    if (!Number.isFinite(data.value.anonymous)) data.value.anonymous = 0;
    if (!Number.isFinite(data.value.first)) data.value.first = 0;
  }
  busy.value = true;
  error.value = "";
  try {
    const res = await axios.put<Meeting>(path(m), {
      version: m.version,
      action,
      register: data.value,
      originalIds: originalIds.value,
      memberIds: m.members?.map((p) => p.id) || [],
      helpers,
      reason: reason.value,
      confirmZero: confirmed.value,
    });
    sync(res.data);
    dialog.value?.close();
    if (action === "complete" || action === "discard") {
      undo.value = undefined;
      editing.value = false;
      subset.value = undefined;
      window.scrollTo(0, 0);
    }
  } catch (e) {
    failure(e);
  } finally {
    busy.value = false;
  }
}
watch(search, async (q) => {
  results.value = [];
  if (q.trim().length < 2 || !current.value) return;
  const url = path(current.value);
  try {
    const res = await axios.get(url + "/search", {
      params: { q, helpers: panel.value === "Helpers" },
    });
    if (q === search.value && current.value && path(current.value) === url)
      results.value = res.data;
  } catch (e) {
    failure(e);
  }
});
function adjust(p: Member) {
  const m = current.value!,
    r = data.value!;
  if (!m.manage || m.published || !m.members) return;
  const i = m.members.findIndex((x) => x.id === p.id);
  if (i < 0) {
    if (r.extra.some((a) => a.personId === p.id)) {
      error.value = "Remove this person from other attendees first.";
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
      "This name already exists. Add a different visitor with the same name?",
    )
  )
    return;
  if (idx >= 0) {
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
      error.value = "Already on the register";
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
      first: !person && (first.value || replaceGuest.value === "first"),
    });
  }
  dialog.value?.close();
  changed();
}
const linkId = ref(0);
async function convert(person?: Member) {
  if (!current.value || busy.value) return;
  if (
    !window.confirm(
      person
        ? "Link visits to " + person.name + "?"
        : "Create a People profile for " +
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
const member = ref<Member>();
const historyDialog = ref<HTMLDialogElement>();
const attendanceRate = computed(() => {
  const expected = reports.value.reduce(
    (sum, m) => sum + (m.members?.length || 0),
    0,
  );
  const present = reports.value.reduce(
    (sum, m) => sum + totals(m.published!, m.mode).present,
    0,
  );
  return expected ? Math.round((present * 100) / expected) + "%" : "—";
});
function status(m: Meeting, id: number) {
  return labels[
    m.published?.marks[m.members?.findIndex((p) => p.id === id) ?? -1] ?? 0
  ];
}
function step(n: number) {
  if (data.value) {
    data.value.anonymous = Math.max(data.value.first, data.value.anonymous + n);
    changed();
  }
}
</script>
<template>
  <div class="app-page attendance">
    <p v-if="error" class="alert" role="alert">
      {{ error }} <button v-if="dirty" @click="save('save')">Retry</button>
    </p>
    <template v-if="!current">
      <h1>Attendance</h1>
      <nav>
        <button
          v-for="t in groups.size
            ? ['Registers', 'Trends', 'People']
            : ['Registers']"
          :key="t"
          :aria-pressed="tab === t"
          @click="
            tab = t;
            if (t !== 'Registers' && !group) group = activeGroup || 0;
          "
        >
          {{ t }}
        </button>
      </nav>
      <select
        v-if="groups.size"
        v-model="group"
        class="app-field"
        aria-label="Group"
      >
        <option v-if="tab === 'Registers'" :value="0">All meetings</option>
        <option v-for="[id, name] in groups" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
      <template v-if="tab === 'Registers'">
        <section
          v-for="m in scoped.filter(due).slice(0, 1)"
          :key="m.key"
          class="hero"
        >
          <span>{{ m.draft ? "CONTINUE YOUR DRAFT" : "READY TO RECORD" }}</span>
          <h2>{{ m.title }}</h2>
          <p>
            {{ date(m) }}
            <template v-if="m.draft && m.members?.length">
              · {{ m.draft.marks.filter(Boolean).length }} of
              {{ m.members.length }} marked</template
            >
          </p>
          <button @click="open(m)">
            {{ m.draft ? "Continue" : "Take" }} attendance →
          </button>
        </section>
        <div class="line">
          <h2>Meetings</h2>
          <input
            v-model="query"
            type="search"
            class="app-field"
            placeholder="Search by title, group or date"
            aria-label="Search meetings"
          />
        </div>
        <nav>
          <button
            v-for="f in ['All', 'To do', 'Complete', 'Tracking off']"
            :key="f"
            :aria-pressed="filter === f"
            @click="filter = f"
          >
            {{ f }}
          </button>
        </nav>
        <section class="panel">
          <button
            class="meeting"
            v-for="m in matches"
            :key="m.key"
            @click="open(m)"
          >
            <span
              ><strong>{{ m.title }}</strong
              ><small
                >{{ date(m) }} · {{ m.groupName || "Church event" }}</small
              ></span
            >
            <span
              >{{
                m.mode === "off"
                  ? "Enable"
                  : due(m)
                    ? m.draft
                      ? "Continue"
                      : "Take attendance"
                    : totals(m.published!, m.mode).total + " attended"
              }}
              ›</span
            >
          </button>
          <p v-if="!matches.length">
            {{
              busy
                ? "Loading meetings…"
                : "No matching meetings in this period."
            }}
          </p>
        </section>
      </template>
      <template v-else-if="tab === 'Trends'">
        <h2>{{ groups.get(activeGroup!) }} · {{ reports.length }} reports</h2>
        <p>
          Regular attendance · {{ attendanceRate }} ·
          {{ history.filter(due).length }} outstanding
        </p>
        <section class="panel">
          <button
            v-for="m in reports"
            :key="m.key"
            class="meeting"
            @click="open(m)"
          >
            <span
              >{{ date(m)
              }}<small
                >{{ totals(m.published!, m.mode).total }} attended ·
                {{ totals(m.published!, m.mode).first }} first visits</small
              ></span
            >
            <span
              ><progress
                :max="m.members?.length || 1"
                :value="totals(m.published!, m.mode).present"
              ></progress>
              {{ totals(m.published!, m.mode).present }} /
              {{ m.members?.length }}</span
            >
          </button>
        </section>
      </template>
      <section v-else class="panel">
        <h2>{{ groups.get(activeGroup!) }}</h2>
        <button
          v-for="p in people"
          :key="p.id"
          class="meeting"
          @click="
            member = p;
            historyDialog?.showModal();
          "
        >
          <b>{{ p.name }}</b
          ><span
            >{{
              reports.filter((m) => status(m, p.id) === "Present").length
            }}
            present · {{ streak(history, p.id) }} consecutive absences ›</span
          >
        </button>
      </section>
      <dialog ref="historyDialog">
        <div class="line">
          <h2>{{ member?.name }}</h2>
          <button @click="historyDialog?.close()">Close</button>
        </div>
        <template v-if="member">
          <button
            v-for="m in reports.filter((r) =>
              r.members?.some((p) => p.id === member?.id),
            )"
            :key="m.key"
            class="meeting"
            @click="
              historyDialog?.close();
              open(m);
            "
          >
            {{ date(m) }} · {{ status(m, member.id) }}
          </button>
        </template>
      </dialog>
      <button :disabled="busy" @click="load(true)">
        Load previous 90 days
      </button>
    </template>
    <template v-else-if="data && stats">
      <div class="line">
        <button :disabled="busy" @click="leave">← Attendance</button
        ><small role="status">{{
          busy
            ? "Saving…"
            : dirty
              ? "Unsaved changes"
              : editing
                ? "Draft"
                : "Complete"
        }}</small>
      </div>
      <h1>{{ current.title }}</h1>
      <p>{{ date(current) }} · {{ current.groupName }}</p>
      <fieldset :disabled="busy">
        <div v-if="current.mode === 'off'" class="panel">
          <button v-if="current.manage" class="primary" @click="save('enable')">
            Enable attendance for this date
          </button>
        </div>
        <div v-else class="layout">
          <div>
            <section v-if="current.mode === 'group'" class="panel">
              <div class="line">
                <h2>Regulars · {{ current.members?.length }}</h2>
                <nav v-if="editing">
                  <button @click="subset = undefined">All</button
                  ><button @click="unmarked">
                    Unmarked · {{ stats.unmarked }}
                  </button>
                </nav>
              </div>
              <button
                v-if="current.manage && !current.published"
                @click="show('Check group list')"
              >
                Check group list for this date
              </button>
              <div v-if="editing" class="line">
                <button v-if="stats.unmarked" @click="bulk">
                  Mark remaining {{ stats.unmarked }} present</button
                ><strong v-else>Everyone marked</strong
                ><button
                  v-if="undo"
                  @click="
                    data.marks = undo;
                    undo = undefined;
                    changed();
                  "
                >
                  Undo
                </button>
              </div>
              <template v-for="(p, i) in current.members" :key="p.id">
                <div
                  class="person"
                  v-if="!editing || !subset || subset.includes(i)"
                >
                  <b>{{ p.name }}</b>
                  <div class="choices" v-if="editing">
                    <button
                      v-for="n in [1, 2, 3]"
                      :key="n"
                      :aria-label="p.name + ', ' + labels[n]"
                      :aria-pressed="data.marks[i] === n"
                      @click="mark(i, n)"
                    >
                      {{ data.marks[i] === n ? "✓ " : "" }}{{ labels[n] }}
                    </button>
                  </div>
                  <span v-else>{{ labels[data.marks[i]!] }}</span>
                </div>
              </template>
            </section>
            <section
              class="panel"
              v-if="['both', 'room'].includes(current.mode)"
            >
              <label
                >Everyone in the room, including named attendees<input
                  class="app-field"
                  :disabled="!editing"
                  v-model.number="data.room"
                  type="number"
                  min="0"
                  inputmode="numeric"
                  @input="changed"
              /></label>
              <p v-if="!stats.valid" class="alert">
                Enter at least {{ stats.minimum }} attendees and check guest
                counts.
              </p>
            </section>
            <section class="panel" v-if="current.mode !== 'room'">
              <div class="line">
                <h2>
                  {{ current.groupId ? "Other attendees" : "Named attendees" }}
                </h2>
                <button v-if="editing" @click="show('Add attendee')">
                  + Add attendee
                </button>
              </div>
              <div v-for="(a, i) in data.extra" :key="i" class="person">
                <div>
                  <b>{{ a.name }}</b
                  ><small>{{
                    a.personId
                      ? "In Flocki"
                      : a.first
                        ? "First visit"
                        : "Named visitor"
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
                  @click="
                    linkId = a.visitorId;
                    show('Convert to person');
                    visitor = a.name;
                    search = a.name;
                  "
                >
                  Convert to person
                </button>
                <button
                  v-if="editing"
                  @click="
                    data.extra.splice(i, 1);
                    changed();
                  "
                >
                  Remove
                </button>
              </div>
            </section>
            <section class="panel" v-if="current.mode !== 'names'">
              <div class="line">
                <h2>Anonymous guests</h2>
                <nav>
                  <button
                    v-if="editing"
                    aria-label="Decrease anonymous guests"
                    @click="step(-1)"
                  >
                    −</button
                  ><input
                    v-if="editing"
                    type="number"
                    min="0"
                    max="999999"
                    v-model.number="data.anonymous"
                    @input="changed"
                    class="app-field"
                    style="width: 85px"
                    aria-label="Anonymous guest count"
                  /><strong v-else>{{ data.anonymous }}</strong
                  ><button
                    v-if="editing"
                    aria-label="Increase anonymous guests"
                    @click="step(1)"
                  >
                    +
                  </button>
                </nav>
              </div>
              <label
                >Of these, first time at church<input
                  class="app-field"
                  :disabled="!editing"
                  type="number"
                  min="0"
                  :max="data.anonymous"
                  v-model.number="data.first"
                  @input="changed"
              /></label>
            </section>
            <section class="panel">
              <label
                >Meeting note<textarea
                  class="app-field"
                  :disabled="!editing"
                  maxlength="2000"
                  rows="3"
                  v-model="data.note"
                  @input="changed"
                ></textarea></label
              ><small>Included on the private meeting report.</small>
            </section>
          </div>
          <aside class="panel">
            <h2>{{ editing ? "Attendance" : "Meeting report" }}</h2>
            <div v-if="current.groupId">
              <p>Regulars · {{ stats.present }} / {{ data.marks.length }}</p>
              <small
                >{{ stats.absent }} absent · {{ stats.apologies }} apologies ·
                {{ stats.unmarked }} unmarked</small
              >
            </div>
            <p>
              {{ current.groupId ? "Others in Flocki" : "People in Flocki" }} ·
              {{ stats.known }}
            </p>
            <p>Named visitors · {{ stats.named }}</p>
            <p>Anonymous guests · {{ data.anonymous }}</p>
            <p v-if="data.room != null && current.mode === 'both'">
              Other unnamed · {{ Math.max(0, data.room - stats.minimum) }}
            </p>
            <small>First time at church · {{ stats.first }} included</small>
            <h2>Total attended · {{ stats.total ?? "—" }}</h2>
            <button v-if="current.manage && !editing" @click="editing = true">
              Correct attendance
            </button>
            <button v-if="current.manage && !dirty" @click="show('Helpers')">
              Manage helpers
            </button>
            <button
              v-if="editing && current.published"
              @click="save('discard')"
            >
              Discard correction
            </button>
            <div v-if="editing" class="foot">
              <b
                >{{ stats.total ?? "—" }} attended
                <small v-if="stats.unmarked"
                  >{{ stats.unmarked }} unmarked</small
                ></b
              ><button
                v-if="current.mode !== 'room'"
                @click="show('Add attendee')"
              >
                + Add</button
              ><button class="primary" @click="show('Review')">Review</button>
            </div>
          </aside>
        </div>
      </fieldset>
      <dialog ref="dialog" @close="dirty && !busy && changed()">
        <div class="line">
          <h2>{{ panel }}</h2>
          <button @click="dialog?.close()">Close</button>
        </div>
        <p class="alert" v-if="error">{{ error }}</p>
        <fieldset :disabled="busy">
          <template v-if="panel === 'Review'">
            <h3>{{ current.title }} · {{ date(current) }}</h3>
            <h2>{{ stats.total ?? "—" }} attended</h2>
            <p>
              {{ stats.present }} regulars · {{ stats.known }} in Flocki ·
              {{ stats.named }} named visitors · {{ data.anonymous }} anonymous
              guests
            </p>
            <p>First visits included · {{ stats.first }}</p>
            <p v-for="n in [2, 3]" :key="n">
              {{ labels[n] }} ·
              {{
                current.members
                  ?.filter((p, i) => data!.marks[i] === n)
                  .map((p) => p.name)
                  .join(", ") || "—"
              }}
            </p>
            <p>{{ data.note }}</p>
            <button
              v-if="stats.unmarked"
              @click="
                unmarked();
                dialog?.close();
                scrollTopPage();
              "
            >
              Show {{ stats.unmarked }} unmarked
            </button>
            <label v-if="stats.total === 0"
              ><input type="checkbox" v-model="confirmed" /> Confirm nobody
              attended</label
            >
            <input
              v-if="current.published"
              class="app-field"
              placeholder="Reason for correction"
              v-model="reason"
            />
            <button
              class="primary"
              :disabled="
                !stats.valid ||
                (!stats.total && !confirmed) ||
                (!!current.published && !reason.trim())
              "
              @click="save('complete')"
            >
              Complete attendance
            </button>
          </template>
          <template v-else>
            <template v-if="panel === 'Helpers'"
              ><p>Give access to this meeting only.</p>
              <button
                v-for="id in current.helpers"
                :key="id"
                @click="
                  save(
                    'helpers',
                    current.helpers.filter((x) => x !== id),
                  )
                "
              >
                Remove
                {{
                  current.helperNames?.find((p) => p.id === id)?.name ||
                  "helper #" + id
                }}
              </button></template
            >
            <template v-if="panel === 'Check group list'"
              ><p>
                Changes apply only to this date. Search below to add a missing
                regular.
              </p>
              <button
                class="meeting"
                v-for="p in current.members"
                :key="p.id"
                @click="adjust(p)"
              >
                {{ p.name }} · Remove from this date
              </button></template
            >
            <select
              class="app-field"
              v-if="panel === 'Add attendee' && data.anonymous"
              v-model="replaceGuest"
            >
              <option value="no">Additional attendee</option>
              <option v-if="data.first" value="first">
                Replace anonymous first visit
              </option>
              <option v-if="data.anonymous > data.first" value="other">
                Replace other anonymous guest
              </option>
            </select>
            <input
              class="app-field"
              type="search"
              placeholder="Search Flocki by name"
              v-model="search"
            />
            <button
              class="meeting"
              v-for="p in results.filter(
                (x) =>
                  panel !== 'Check group list' ||
                  !current?.members?.some((y) => y.id === x.id),
              )"
              :key="p.id"
              @click="
                panel === 'Helpers'
                  ? save('helpers', [...current.helpers, p.id])
                  : panel === 'Convert to person'
                    ? convert(p)
                    : panel === 'Check group list'
                      ? adjust(p)
                      : add(p)
              "
            >
              {{ p.name }} ·
              {{
                panel === "Helpers"
                  ? "Assign"
                  : panel === "Convert to person"
                    ? "Link"
                    : "Add"
              }}
            </button>
            <template
              v-if="panel !== 'Helpers' && panel !== 'Check group list'"
            >
              <h3>
                {{
                  panel === "Add attendee"
                    ? "Named visitor"
                    : "New visitor profile"
                }}
              </h3>
              <template v-if="panel === 'Add attendee'"
                ><button
                  v-for="p in current.visitors?.filter(
                    (v) =>
                      !v.personId &&
                      !data!.extra.some((a) => a.visitorId === v.id),
                  )"
                  :key="p.id"
                  @click="add(undefined, p)"
                >
                  Returning · {{ p.name }}
                </button></template
              >
              <input
                class="app-field"
                placeholder="Full name"
                maxlength="100"
                v-model="visitor"
              />
              <label v-if="panel === 'Add attendee'"
                ><input type="checkbox" v-model="first" /> First time at
                church</label
              >
              <button
                class="primary"
                :disabled="!visitor.trim()"
                @click="panel === 'Add attendee' ? add() : convert()"
              >
                {{
                  panel === "Add attendee" ? "Add visitor" : "Create and link"
                }}
              </button>
            </template></template
          >
        </fieldset>
      </dialog>
    </template>
  </div>
</template>
<style scoped>
.attendance {
  max-width: 1180px;
  overflow-wrap: anywhere;
  padding-bottom: 100px;
}
.panel,
.hero,
dialog {
  background: white;
  border: 1px solid #dde6ef;
  border-radius: 15px;
  padding: 18px;
  margin: 14px 0;
}
.hero {
  background: linear-gradient(110deg, #103857, #075e7b);
  color: white;
  padding: 26px;
}
.hero h2 {
  font-size: 24px;
  color: white;
  margin: 9px 0;
}
.hero span {
  font-size: 12px;
  letter-spacing: 0.08em;
  color: #a4ebe5;
}
.hero button {
  margin-top: 16px;
}
.line,
.person,
.meeting,
nav,
.foot,
.choices {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.line,
.meeting,
.person,
.foot {
  justify-content: space-between;
}
.person,
.meeting {
  padding: 10px 0;
  border-top: 1px solid #e4ebf2;
  margin-top: 8px;
}
button {
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid #ccd9e6;
  border-radius: 9px;
  color: #075985;
  background: white;
  font-size: 14px;
  font-weight: 600;
}
button.meeting {
  width: 100%;
  text-align: left;
  border-width: 1px 0 0;
  border-radius: 0;
}
button:hover {
  background: #eef8ff;
}
button:disabled {
  opacity: 0.6;
}
.primary,
button[aria-pressed="true"] {
  background: #0369a1;
  color: white;
}
.choices button[aria-pressed="true"] {
  background: #dcf6eb;
  color: #116143;
  border-color: #169870;
}
.choices button:nth-child(2)[aria-pressed="true"] {
  background: #ffeded;
  color: #a0343b;
  border-color: #d56868;
}
.choices button:nth-child(3)[aria-pressed="true"] {
  background: #fff3d8;
  color: #834806;
  border-color: #e3af54;
}
small {
  display: block;
  color: #566a80;
  font-size: 14px;
}
.alert {
  background: #fff1e3;
  color: #89411a;
  padding: 10px;
}
.layout {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) 310px;
  align-items: start;
}
aside {
  position: sticky;
  top: 80px;
  display: grid;
  gap: 13px;
}
dialog {
  margin: auto;
  width: min(460px, 96vw);
  max-height: 90dvh;
}
dialog::backdrop {
  background: #14263b80;
}
dialog fieldset {
  display: grid;
  gap: 14px;
  margin-top: 14px;
}
fieldset {
  min-width: 0;
}
.line input {
  max-width: 320px;
}
@media (max-width: 1100px) {
  .layout {
    display: block;
  }
  .foot {
    position: fixed;
    bottom: 0;
    right: 0;
    left: 0;
    background: white;
    padding: 12px 14px calc(12px + env(safe-area-inset-bottom));
    box-shadow: 0 -3px 16px #1232;
    z-index: 15;
  }
  aside {
    position: static;
  }
}
@media (max-width: 650px) {
  .panel {
    padding: 12px;
  }
  .choices {
    width: 100%;
    gap: 4px;
  }
  .choices button {
    flex: 1;
    padding: 6px 2px;
    font-size: 13px;
  }
  dialog {
    margin: auto auto 0;
    width: 100%;
    max-width: 100%;
    border-radius: 18px 18px 0 0;
  }
}
</style>
