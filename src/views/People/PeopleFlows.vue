<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from "vue";
import { useRoute } from "vue-router";
import type { AxiosInstance } from "axios";
import { hasPermission } from "@/accessSession";
import CachedImage from "@/components/CachedImage.vue";
import { getPersonImageUrl } from "@/imageUtils";
import {
  actionLabel,
  definition,
  initials,
  nextStep,
  type Flow,
  type Card,
  type Step,
  type Options,
} from "@/api/peopleFlows";

const props = defineProps<{ personId?: number }>();
const http = inject<AxiosInstance>("axios")!;
const route = useRoute();
const settings = computed(() => route.name === "flow-settings");
const manage = computed(() => hasPermission("people_flows.manage"));
const view = computed(
  () => hasPermission("people_flows.view") && hasPermission("people.view"),
);
const progress = computed(
  () => view.value && hasPermission("people_flows.progress"),
);
const root = "/people-flows";
const flows = ref<Flow[]>([]),
  draft = ref<Flow>(),
  defaults = ref<Options>();
const fields: Record<keyof Options, string> = {
  flexible: "Allow credit for later steps out of order",
  repeat: "Allow a new run after completion or withdrawal",
  corrections: "Allow managers to undo the last credit with a reason",
  notifyActor: "Include the operator if selected as a recipient",
};
const options = computed(() =>
  settings.value ? defaults.value : draft.value?.options,
);
const flow = computed(() =>
  flows.value.find((f) => f.id === Number(route.params.flowId)),
);
const byId = (id: number) => flows.value.find((f) => f.id === id)!;
const targets = ref<{ name: string; key: string; available: boolean }[]>([]);
const candidates = ref<{ name: string; id: number }[]>([]);
const columns = ref<{ step: number; count: number; cards: Card[] }[]>([]);
const active = ref<Card[]>([]),
  history = ref<Card[]>([]);
const selected = ref<number>(),
  filter = ref("published"),
  search = ref(""),
  query = ref(""),
  busy = ref(false),
  message = ref(""),
  error = ref("");
const dragging = ref<Card>(),
  index = ref(-1),
  adding = ref(false),
  failed = ref<number[]>([]);
const available = computed(() =>
  flows.value.filter(
    (f) =>
      f.state === "published" && !active.value.some((c) => c.flow === f.id),
  ),
);
let generation = 0;
async function refresh() {
  const stamp = ++generation;
  error.value = "";
  try {
    if (settings.value) {
      defaults.value = (await http.get(root + "/settings")).data;
      return;
    }
    const list: Flow[] = (await http.get(root)).data;
    if (stamp !== generation) return;
    if (props.personId) {
      const { data } = await http.get("/people/" + props.personId + "/flows");
      if (stamp !== generation) return;
      active.value = data.active.filter((c: Card) =>
        list.some((f) => f.id === c.flow),
      );
      history.value = data.history;
    } else if (route.params.flowId) {
      const current = list.find((f) => f.id === Number(route.params.flowId));
      if (!current || !view.value) throw Error();
      const { data } = await http.get(root + "/" + current.id + "/board", {
        params: { q: search.value },
      });
      if (stamp !== generation) return;
      if (data.revision !== current.revision) throw Error();
      columns.value = data.columns;
      if (!selected.value && route.query.card) {
        selected.value = columns.value.find(col => col.cards.some(card => String(card.id) === route.query.card))?.step;
      }
      if (!current.steps.some((s) => s.id === selected.value))
        selected.value = current.steps[0].id;
    }
    flows.value = list;
    await nextTick();
    if (route.query.card)
      document
        .getElementById("run-" + route.query.card)
        ?.scrollIntoView({ block: "nearest" });
  } catch {
    if (stamp === generation) {
      flows.value = [];
      active.value = [];
      history.value = [];
      columns.value = [];
      error.value = "Could not load People Flows.";
    }
  }
}
async function more(step?: number) {
  const col = columns.value.find((c) => c.step === step);
  const stamp = generation;
  try {
    if (col) {
      const { data } = await http.get(root + "/" + flow.value!.id + "/board", {
        params: { q: search.value, step, cursor: col.cards.length },
      });
      if (stamp === generation) col.cards.push(...data.columns[0].cards);
    } else {
      const { data } = await http.get("/people/" + props.personId + "/flows", {
        params: { cursor: history.value.length },
      });
      if (stamp === generation) history.value.push(...data.history);
    }
  } catch {
    error.value = "Could not load more results.";
  }
}
function focus() {
  if (!busy.value && !draft.value && !settings.value) refresh();
}
onMounted(() => window.addEventListener("focus", focus));
onUnmounted(() => {
  generation++;
  window.removeEventListener("focus", focus);
});
watch(
  () => route.fullPath,
  () => {
    selected.value = undefined;
    draft.value = undefined;
    search.value = "";
    adding.value = false;
    flows.value = [];
    message.value = "";
    refresh();
  },
  { immediate: true },
);
let timer: ReturnType<typeof setTimeout>;
watch(search, () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 250);
});
watch(query, async (q) => {
  candidates.value = [];
  if (!q.trim()) return;
  try {
    const { data } = await http.get(root + "/candidates", { params: { q } });
    if (q === query.value) candidates.value = data;
  } catch {
    error.value = "Search failed.";
  }
});
async function submit(save: () => Promise<any>, success: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    const result = await save();
    message.value = result?.data?.warning
      ? "Progress saved. No eligible recipient could be notified."
      : success;
    draft.value = undefined;
    adding.value = false;
    query.value = "";
    await refresh();
  } catch (e: any) {
    const detail = e.response?.data?.detail;
    if (e.response?.status === 409) {
      await refresh();
      error.value =
        (typeof detail === "string" ? detail : "Progress changed.") +
        " Latest data reloaded.";
    } else
      error.value =
        typeof detail === "string"
          ? detail
          : "Could not save. Check your entries and try again.";
  } finally {
    busy.value = false;
    dragging.value = undefined;
  }
}
function command(
  f: Flow,
  person: number,
  c?: Card,
  operation?: string,
  credit?: Step,
) {
  const dest = c ? nextStep(f, c) : f.steps[0];
  const op = operation || (c ? (dest ? "advance" : "complete") : "enrol");
  let reason = "";
  if (op === "correct_previous") {
    reason = window.prompt("Reason for correction")?.trim() || "";
    if (!reason) return;
  }
  const title =
    op === "withdraw"
      ? "Withdraw from " + f.name
      : op === "credit"
        ? "Record credit for " + credit?.name
        : reason
          ? "Undo last credit"
          : c
            ? actionLabel(f, c)
            : "Enter " + f.name + " · " + dest.name;
  const audience = ["enrol", "advance"].includes(op)
    ? dest?.audience.join(", ")
    : "";
  if (
    !window.confirm(
      title +
        "?\n" +
        (audience
          ? "Notify configured recipients by " + audience + "."
          : "No notifications will be sent."),
    )
  )
    return;
  const shared = { command: crypto.randomUUID(), revision: f.revision };
  submit(
    () =>
      c
        ? http.post("/people-flow-enrolments/" + c.id + "/transitions", {
            ...shared,
            version: c.version,
            operation: op,
            reason,
            credit: credit?.id,
          })
        : http.post(root + "/" + f.id + "/enrolments", { ...shared, person }),
    "Progress saved.",
  );
}
function blank(): Step {
  return { name: "", instructions: "", actions: [], audience: [] };
}
async function edit(f?: Flow) {
  try {
    const [opts, people] = await Promise.all([
      http.get(root + "/settings"),
      http.get(root + "/targets"),
    ]);
    targets.value = people.data;
    draft.value = f
      ? JSON.parse(JSON.stringify(f))
      : {
          name: "",
          description: "",
          options: opts.data,
          steps: [blank()],
          revision: 0,
        };
    message.value = "";
  } catch {
    error.value = "Unable to load the editor.";
  }
}
function reorder(from: number, to: number) {
  const steps = draft.value!.steps;
  if (from >= 0 && to >= 0 && to < steps.length && !draft.value!.locked)
    steps.splice(to, 0, steps.splice(from, 1)[0]);
}
function lifecycle(f: Flow, action: string) {
  if (
    action === "publish" &&
    !window.confirm(
      "Publish " +
        f.name +
        "?\n" +
        f.steps
          .map(
            (s) =>
              s.name + " · " + (s.audience.join(", ") || "No notifications"),
          )
          .join("\n"),
    )
  )
    return;
  if (
    action === "archive" &&
    !window.confirm("Stop new enrolments? Active runs can still finish.")
  )
    return;
  submit(
    () =>
      http
        .post(
          root + "/" + f.id + "/" + action,
          {},
          { params: { revision: f.revision } },
        )
        .then((r) => {
          filter.value = r.data.state;
          return r;
        }),
    "Flow saved.",
  );
}
function save() {
  const f = draft.value;
  submit(
    () =>
      settings.value
        ? http.put(root + "/settings", defaults.value)
        : f!.id
          ? http.put(root + "/" + f!.id, definition(f!))
          : http.post(root, definition(f!)),
    "Settings and changes saved.",
  );
  if (f) filter.value = f.state || "draft";
}
function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}
const days = (c: Card) =>
  Math.floor((Date.now() - Date.parse(c.entered)) / 86400000);
</script>
<template>
  <section class="flows" :class="{ panel: personId }">
    <div class="line">
      <h2>
        {{
          personId
            ? "Active flows"
            : settings
              ? "People Flows · Settings"
              : draft
                ? "Flow editor"
                : flow?.name || "People Flows"
        }}
      </h2>
      <RouterLink v-if="flow" to="/people/flows">All flows</RouterLink>
      <button v-if="personId && progress" @click="adding = !adding">
        Add to flow
      </button>
    </div>
    <p role="status" v-if="message">{{ message }}</p>
    <p role="alert" v-if="error">
      {{ error }} <button @click="refresh">Reload</button>
    </p>
    <fieldset :disabled="busy">
      <template v-if="personId">
        <div v-if="adding">
          <button
            v-for="f in available"
            :key="f.id"
            @click="command(f, personId)"
          >
            {{ f.name }}
          </button>
          <p v-if="!available.length">No published flows available.</p>
        </div>
        <p v-if="!active.length && !error">No active flows</p>
        <article v-for="c in active" :key="c.id" class="line">
          <RouterLink :to="'/people/flows/' + c.flow + '?card=' + c.id">{{
            byId(c.flow).name
          }}</RouterLink>
          <span
            >{{ byId(c.flow).steps.find((s) => s.id === c.step)?.name }} ·
            {{ c.credits.length + 1 }} of {{ byId(c.flow).steps.length }} ·
            {{ date(c.entered) }}</span
          >
          <button v-if="progress" @click="command(byId(c.flow), personId, c)">
            {{ actionLabel(byId(c.flow), c) }}
          </button>
        </article>
        <details v-if="history.length">
          <summary>Completed and withdrawn</summary>
          <p v-for="c in history" :key="c.id">
            {{ byId(c.flow)?.name }} · {{ c.status }} · {{ date(c.ended!) }}
          </p>
          <button v-if="history.length % 25 === 0" @click="more()">
            Load more
          </button>
        </details>
      </template>
      <form v-else-if="settings || draft" @submit.prevent="save">
        <p v-if="settings">
          Defaults for new flows. Existing flows keep their settings.
        </p>
        <template v-if="draft"
          ><label
            >Flow name
            <input required maxlength="120" v-model.trim="draft.name"
          /></label>
          <label>Description <textarea v-model="draft.description" /></label
        ></template>
        <div v-if="options" class="choices">
          <label v-for="(title, key) in fields" :key="key"
            ><input
              type="checkbox"
              :disabled="key === 'flexible' && draft?.locked"
              v-model="options[key]"
            />
            {{ title }}</label
          >
        </div>
        <template v-if="draft">
          <p v-if="draft.locked">
            Duplicate this flow to change the steps or attendance order.
          </p>
          <article
            v-for="(s, i) in draft.steps"
            :key="s.id || i"
            @dragover.prevent
            @drop.prevent="reorder(index, i)"
          >
            <div class="line">
              <span
                :draggable="!draft.locked"
                @dragstart="index = i"
                @dragend="index = -1"
                >⠿ Step {{ i + 1 }}</span
              >
              <input
                required
                maxlength="120"
                placeholder="Step name"
                :disabled="draft.locked"
                v-model.trim="s.name"
              />
              <template v-if="!draft.locked">
                <button
                  type="button"
                  aria-label="Move up"
                  :disabled="!i"
                  @click="reorder(i, i - 1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  :disabled="i === draft.steps.length - 1"
                  @click="reorder(i, i + 1)"
                >
                  ↓
                </button>
                <button
                  type="button"
                  :disabled="draft.steps.length === 1"
                  @click="draft.steps.splice(i, 1)"
                >
                  Remove
                </button></template
              >
            </div>
            <textarea
              v-model="s.instructions"
              placeholder="Instructions (optional)"
            />
            <details>
              <summary>
                When someone enters this step ·
                {{ s.actions.length }} notifications
              </summary>
              <div v-for="(a, j) in s.actions" :key="j">
                <label
                  ><input type="checkbox" v-model="a.enabled" /> Internal
                  notification</label
                >
                <select
                  multiple
                  required
                  v-model="a.targets"
                  aria-label="Notification recipients"
                >
                  <optgroup
                    v-for="kind in ['user', 'group', 'role']"
                    :label="
                      kind === 'user'
                        ? 'Accounts'
                        : kind === 'role'
                          ? 'Access roles'
                          : 'Groups'
                    "
                    :key="kind"
                  >
                    <option
                      v-for="t in targets.filter((t) =>
                        t.key.startsWith(kind + ':'),
                      )"
                      :key="t.key"
                      :value="t.key"
                    >
                      {{ t.name
                      }}{{ t.available ? "" : " · no eligible account" }}
                    </option>
                  </optgroup>
                </select>
                <p
                  v-if="
                    a.targets.some(
                      (k) => !targets.some((t) => t.key === k && t.available),
                    )
                  "
                >
                  Some recipients are unavailable or have no eligible account.
                </p>
                <button type="button" @click="s.actions.splice(j, 1)">
                  Remove notification
                </button>
              </div>
              <button
                type="button"
                @click="
                  s.actions.push({
                    enabled: true,
                    targets: [],
                    kind: 'internal_notification',
                  })
                "
              >
                Add notification
              </button>
            </details>
          </article>
          <button
            type="button"
            v-if="!draft.locked"
            @click="draft.steps.push(blank())"
          >
            + Add step
          </button>
          <button type="button" @click="draft = undefined">Cancel</button>
        </template>
        <button class="primary" :disabled="!options">
          Save {{ settings ? "defaults" : "flow" }}
        </button>
      </form>
      <template v-else-if="flow">
        <p>{{ flow.description }}</p>
        <div class="line">
          <input type="search" placeholder="Search board" v-model="search" />
          <select class="mobile" v-model="selected" aria-label="Current step">
            <option v-for="s in flow.steps" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </select>
          <button
            v-if="progress && flow.state === 'published'"
            @click="adding = !adding"
          >
            + Add person
          </button>
        </div>
        <div v-if="adding">
          <input placeholder="Find a person" v-model="query" /><button
            v-for="p in candidates"
            :key="p.id"
            @click="command(flow, p.id)"
          >
            {{ p.name }} #{{ p.id }}
          </button>
        </div>
        <p v-if="dragging">
          Drop on the next outstanding step only. Use the button to complete the
          final step.
        </p>
        <div class="board">
          <div
            class="lane"
            v-for="(col, i) in columns"
            :key="col.step"
            :class="{
              hiddenLane: selected !== col.step,
              muted: dragging && nextStep(flow, dragging)?.id !== col.step,
            }"
            @dragover="
              dragging &&
              nextStep(flow, dragging)?.id === col.step &&
              $event.preventDefault()
            "
            @drop.prevent="
              dragging &&
              nextStep(flow, dragging)?.id === col.step &&
              command(flow, dragging.person, dragging)
            "
          >
            <h3>
              {{ flow.steps[i]?.name }} <small>{{ col.count }}</small>
            </h3>
            <p>{{ flow.steps[i]?.instructions }}</p>
            <article
              v-for="c in col.cards"
              :key="c.id"
              :id="'run-' + c.id"
              :class="{ highlight: String(c.id) === route.query.card }"
              :draggable="progress && !busy && !!nextStep(flow, c)"
              @dragstart="dragging = c"
              @dragend="dragging = undefined"
            >
              <RouterLink class="line" :to="'/people/' + c.person"
                ><CachedImage
                  v-if="c.image && !failed.includes(c.id)"
                  class="avatar"
                  :src="getPersonImageUrl({ profileImage: { id: c.image } })"
                  @error="failed.push(c.id)"
                /><span v-else class="avatar">{{ initials(c.name) }}</span
                >{{ c.name }}</RouterLink
              >
              <p>
                {{ days(c) === 0 ? "Today" : days(c) + "d in step" }} ·
                {{ date(c.entered) }}
              </p>
              <template v-if="progress">
                <button @click="command(flow, c.person, c)">
                  {{ actionLabel(flow, c) }}
                </button>
                <details>
                  <summary>More actions</summary>
                  <template v-if="flow.options.flexible"
                    ><button
                      v-for="s in flow.steps.filter(
                        (s) => s.id !== c.step && !c.credits.includes(s.id!),
                      )"
                      :key="s.id"
                      @click="command(flow, c.person, c, 'credit', s)"
                    >
                      Credit {{ s.name }}
                    </button></template
                  >
                  <button
                    v-if="
                      manage && flow.options.corrections && c.credits.length
                    "
                    @click="command(flow, c.person, c, 'correct_previous')"
                  >
                    Undo last credit
                  </button>
                  <button @click="command(flow, c.person, c, 'withdraw')">
                    Withdraw
                  </button>
                </details></template
              >
            </article>
            <button v-if="col.count > col.cards.length" @click="more(col.step)">
              Load more
            </button>
          </div>
        </div>
      </template>
      <template v-else-if="!route.params.flowId">
        <div class="line">
          <select v-model="filter" aria-label="Flow status">
            <option value="published">Published</option>
            <option v-if="manage" value="draft">Drafts</option>
            <option value="archived">Archived</option>
          </select>
          <template v-if="manage"
            ><button class="primary" @click="edit()">+ Create flow</button
            ><RouterLink to="/settings/people-flows"
              >Settings</RouterLink
            ></template
          >
        </div>
        <article
          v-for="f in flows.filter((f) => f.state === filter)"
          :key="f.id"
        >
          <h3>{{ f.name }}</h3>
          <p>{{ f.description }}</p>
          <p>{{ f.steps.map((s) => s.name).join(" → ") }}</p>
          <RouterLink
            v-if="view && f.state !== 'draft'"
            :to="'/people/flows/' + f.id"
            >Open board · {{ f.count }} active</RouterLink
          >
          <template v-if="manage"
            ><button v-if="f.state !== 'archived'" @click="edit(f)">Edit</button
            ><button @click="lifecycle(f, 'duplicate')">Duplicate</button
            ><button
              v-if="f.state === 'draft'"
              @click="lifecycle(f, 'publish')"
            >
              Publish</button
            ><button
              v-if="f.state !== 'archived'"
              @click="lifecycle(f, 'archive')"
            >
              Archive
            </button></template
          >
        </article>
      </template>
    </fieldset>
  </section>
</template>
<style scoped>
.flows {
  color: #20384a;
  min-width: 0;
  font-size: 14px;
  padding: 16px;
  overflow-wrap: anywhere;
}
.panel,
article,
form {
  background: white;
  border: 1px solid #dbe5ed;
  border-radius: 12px;
  margin: 10px 0;
  padding: 16px;
}
form {
  max-width: 820px;
}
fieldset {
  min-width: 0;
}
h2,
h3 {
  font-weight: 650;
  font-size: 21px;
}
h3,
.panel h2 {
  font-size: 16px;
}
.line {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin: 8px 0;
}
a,
button {
  color: #07678e;
  font-weight: 600;
}
button,
input:not([type="checkbox"]),
select,
textarea {
  border: 1px solid #cedee7;
  padding: 8px 12px;
  border-radius: 8px;
  background: white;
  max-width: 100%;
  margin: 4px;
}
textarea,
select[multiple] {
  display: block;
  width: 98%;
}
button:hover,
.choices {
  background: #edf7fa;
}
button.primary {
  background: #075e82;
  color: white;
}
button:disabled {
  opacity: 0.48;
}
summary,
button {
  cursor: pointer;
}
summary,
p {
  color: #526777;
  margin: 8px 0;
  font-size: 13px;
}
label {
  display: block;
  margin: 8px;
}
.choices {
  padding: 8px;
  border-radius: 10px;
}
.board {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  align-items: stretch;
}
.lane {
  background: #edf3f7;
  padding: 14px;
  flex: 1 0 265px;
  border-radius: 14px;
  min-height: 270px;
}
.lane small,
.avatar {
  background: #d5e9ed;
  color: #175962;
  border-radius: 20px;
  padding: 4px 9px;
}
.avatar {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  object-fit: cover;
  padding: 0;
}
.highlight {
  outline: 2px solid #138693;
}
.muted {
  opacity: 0.45;
}
.mobile {
  display: none;
}
[role="alert"] {
  color: #ad331b;
}
[role="status"] {
  color: #08685d;
}
@media (max-width: 700px) {
  .mobile {
    display: block;
  }
  .hiddenLane {
    display: none;
  }
  .lane {
    flex-basis: 100%;
    min-width: 0;
  }
  .flows {
    padding: 8px;
  }
}
</style>
