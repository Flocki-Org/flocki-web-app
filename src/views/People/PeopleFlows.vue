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
import FlowToast from "./FlowToast.vue";
import FlowTaskDialog from "./FlowTaskDialog.vue";
import FlowEditor from "./FlowEditor.vue";
import FlowOptions from "./FlowOptions.vue";
import Icon from "./FlowIcon.vue";
import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";
import type { AxiosInstance } from "axios";
import { accessIdentity, hasPermission } from "@/accessSession";
import CachedImage from "@/components/CachedImage.vue";
import { getPersonImageUrl } from "@/imageUtils";
import {
  actionLabel,
  taskOwner,
  sharedReminder,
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
const myTasks = computed(() => !props.personId && route.name === "my-tasks");
const tasks = ref<Card[]>([]);
const opened = ref<Card>();
const toast = ref<{ message: string; warning?: boolean; error?: boolean }>();
function completeOpened() {
  const card = opened.value;
  if (card && progress.value && !busy.value)
    command(byId(card.flow), card.person, card);
}
const owner = (card: Card) => taskOwner(card, accessIdentity.value?.user.id);
function openCard(event: MouseEvent, card: Card) {
  if (dragging.value || busy.value || (event.target as Element).closest("button,a,details,form")) return;
  opened.value = card;
}
const assignment = ref<{ card: Card; assignee: string; deadline: string; revision: number }>();
async function assign(c: Card) {
  const stamp = generation;
  const revision = byId(c.flow).revision;
  busy.value = true;
  try {
    const {data} = await http.get(root + "/targets");
    if (stamp !== generation) return;
    targets.value = data;
    assignment.value = {card:c, revision, assignee:c.assignee || "", deadline:c.deadline || ""};
  } catch {
    error.value = "Could not load assignees.";
  } finally {
    busy.value = false;
  }
}
function saveAssignment() {
  const item = assignment.value!;
  assignment.value = undefined;
  submit(() => http.post("/people-flow-enrolments/" + item.card.id + "/transitions", {
    operation:"assign", command:crypto.randomUUID(), version:item.card.version, revision:item.revision,
    assignee:item.assignee || null, deadline:item.deadline || null,
  }), "Task updated.");
}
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
const loading = ref(true),
  finding = ref(false),
  warning = ref(false),
  hasMore = ref(false);
const states = computed(() =>
  manage.value ? ["published", "draft", "archived"] : ["published", "archived"],
);
const listed = computed(() =>
  flows.value.filter((f) => f.state === filter.value),
);
const filters: Record<string, string> = {
  published: "Published",
  draft: "Drafts",
  archived: "Archived",
};
const total = computed(() =>
  columns.value.reduce((sum, c) => sum + c.count, 0),
);
const savedOptions = ref("");
const changed = computed(
  () => defaults.value && JSON.stringify(defaults.value) !== savedOptions.value,
);
const flow = computed(() =>
  flows.value.find((f) => f.id === Number(route.params.flowId)),
);
const byId = (id: number) => flows.value.find((f) => f.id === id)!;
const targets = ref<{ name: string; key: string; available: boolean; assignable?: boolean }[]>([]);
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
  adding = ref(false),
  failed = ref<number[]>([]);
const available = computed(() =>
  flows.value.filter(
    (f) =>
      f.state === "published" && !active.value.some((c) => c.flow === f.id),
  ),
);
const compact = ref(false);
const preference = computed(
  () =>
    "flocki:board:" +
    accessIdentity.value?.user?.id +
    ":" +
    route.params.flowId,
);
watch(
  preference,
  (key) => {
    stopTouch();
    try {
      compact.value = localStorage.getItem(key) === "compact";
    } catch {
      compact.value = false;
    }
  },
  { immediate: false },
);
onMounted(() => {
  try {
    compact.value = localStorage.getItem(preference.value) === "compact";
  } catch {
    compact.value = false;
  }
});
function setMode(value: boolean) {
  compact.value = value;
  try {
    localStorage.setItem(preference.value, value ? "compact" : "detailed");
  } catch {
    /* Private browsing can disable storage. */
  }
}
const destination = ref<HTMLElement>();
let hold: ReturnType<typeof setTimeout>;
let origin: Touch | undefined;
const over = ref(false);
function stopTouch() {
  clearTimeout(hold);
  origin = undefined;
  dragging.value = undefined;
  over.value = false;
}
onUnmounted(stopTouch);
function startTouch(e: TouchEvent, c: Card) {
  stopTouch();
  if (!compact.value || !progress.value || busy.value || e.touches.length !== 1)
    return;
  origin = e.touches[0];
  hold = setTimeout(() => (dragging.value = c), 350);
}
function hit(t: Touch) {
  const el = document.elementFromPoint(t.clientX, t.clientY);
  return (
    !!el && (destination.value?.contains(el) || !!el.closest(".lane.drop"))
  );
}
function touchMove(e: TouchEvent) {
  if (!origin) return;
  if (e.touches.length !== 1) return stopTouch();
  const t = e.touches[0];
  if (dragging.value) {
    e.preventDefault();
    over.value = !!hit(t);
  } else if (
    Math.hypot(t.clientX - origin.clientX, t.clientY - origin.clientY) > 9
  )
    stopTouch();
}
function finishTouch(e: TouchEvent) {
  if (origin && dragging.value) {
    e.preventDefault();
    if (hit(e.changedTouches[0])) dropCard();
  }
  stopTouch();
}
function dropCard() {
  if (flow.value && dragging.value && progress.value && !busy.value)
    command(flow.value, dragging.value.person, dragging.value);
  stopTouch();
}
let generation = 0;
async function refresh() {
  const stamp = ++generation;
  error.value = "";
  try {
    if (settings.value) {
      const { data } = await http.get(root + "/settings");
      if (stamp !== generation) return;
      defaults.value = data;
      savedOptions.value = JSON.stringify(data);
      return;
    }
    const list: Flow[] = (await http.get(root)).data;
    if (stamp !== generation) return;
    if (myTasks.value) {
      const {data} = await http.get(root + "/my-tasks");
      if (stamp !== generation) return;
      tasks.value = data.filter((c: Card) => list.some(f => f.id === c.flow));
    } else if (props.personId) {
      const { data } = await http.get("/people/" + props.personId + "/flows");
      if (stamp !== generation) return;
      active.value = data.active.filter((c: Card) =>
        list.some((f) => f.id === c.flow),
      );
      history.value = data.history;
      hasMore.value = data.history.length === 25;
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
        selected.value = columns.value.find((col) =>
          col.cards.some((card) => String(card.id) === route.query.card),
        )?.step;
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
      tasks.value = [];
      flows.value = [];
      active.value = [];
      history.value = [];
      columns.value = [];
      error.value = "Could not load People Flows.";
    }
  } finally {
    if (stamp === generation) loading.value = false;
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
      if (stamp === generation) {
        history.value.push(...data.history);
        hasMore.value = data.history.length === 25;
      }
    }
  } catch {
    error.value = "Could not load more results.";
  }
}
function focus() {
  if (!busy.value && !draft.value && !settings.value && !pending.value && !opened.value && !assignment.value)
    refresh();
}
onMounted(() => window.addEventListener("focus", focus));
onUnmounted(() => {
  generation++;
  clearTimeout(timer);
  clearTimeout(personTimer);
  window.removeEventListener("focus", focus);
});
function discardSettings() {
  return (
    !settings.value ||
    !changed.value ||
    confirm("Discard your changes to the flow defaults?")
  );
}
onBeforeRouteLeave(discardSettings);
onBeforeRouteUpdate(discardSettings);
const dialog = ref<HTMLDialogElement>();
const pending = ref<{
  title: string;
  detail: string;
  button: string;
  reason: boolean;
  run: (reason: string) => void;
}>();
const reason = ref("");
async function ask(
  title: string,
  detail: string,
  button: string,
  run: (reason: string) => void,
  correction = false,
) {
  reason.value = "";
  pending.value = { title, detail, button, reason: correction, run };
  await nextTick();
  dialog.value?.showModal();
}
function confirmAction() {
  const action = pending.value;
  if (!action || (action.reason && !reason.value.trim())) return;
  dialog.value?.close();
  pending.value = undefined;
  action.run(reason.value.trim());
}
watch(
  () => route.fullPath,
  () => {
    toast.value = undefined;
    opened.value = undefined;
    tasks.value = [];
    assignment.value = undefined;
    loading.value = true;
    query.value = "";
    active.value = [];
    history.value = [];
    pending.value = undefined;
    defaults.value = undefined;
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
let personTimer: ReturnType<typeof setTimeout>;
watch(query, (q) => {
  clearTimeout(personTimer);
  candidates.value = [];
  finding.value = !!q.trim();
  if (!finding.value) return;
  personTimer = setTimeout(async () => {
    try {
      const { data } = await http.get(root + "/candidates", {
        params: { q: q.trim() },
      });
      if (q === query.value) candidates.value = data;
    } catch {
      if (q === query.value) error.value = "Could not search for people.";
    } finally {
      if (q === query.value) finding.value = false;
    }
  }, 220);
});
async function submit(save: () => Promise<any>, success: string, taskAction = false) {
  if (busy.value) return;
  const path = route.fullPath;
  busy.value = true;
  error.value = "";
  message.value = "";
  toast.value = undefined;
  try {
    const result = await save();
    if (path !== route.fullPath) return;
    warning.value = !!result?.data?.warning;
    const outcome = warning.value
      ? success + " No eligible recipient could be notified."
      : success;
    if (taskAction) toast.value = { message: outcome, warning: warning.value };
    else message.value = outcome;
    if (draft.value) filter.value = draft.value.state || "draft";
    draft.value = undefined;
    adding.value = false;
    query.value = "";
    await refresh();
  } catch (e: any) {
    if (path !== route.fullPath) return;
    const detail = e.response?.data?.detail;
    if (e.response?.status === 409 && draft.value) {
      error.value =
        "The flow has changed. Your edits are still here. Reopen the flow before making further changes.";
    } else if (e.response?.status === 409) {
      await refresh();
      if (path !== route.fullPath) return;
      if (error.value) {
        if (taskAction) toast.value = { message: error.value, error: true };
        return;
      }
      error.value =
        (typeof detail === "string" ? detail : "Progress changed.") +
        " Latest data reloaded.";
    } else
      error.value =
        typeof detail === "string"
          ? detail
          : "Could not save. Check your entries and try again.";
    if (taskAction) {
      toast.value = { message: error.value, error: true };
      error.value = "";
    }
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
  const name = c?.name || candidates.value.find((p) => p.id === person)?.name;
  const title =
    op === "withdraw"
      ? "Withdraw from " + f.name
      : op === "credit"
        ? "Mark “" + credit?.name + "” as complete"
        : op === "correct_previous"
          ? "Reopen the most recently completed step"
          : c
            ? actionLabel(f, c)
            : "Join " + f.name + " at " + dest?.name;
  const audience = ["enrol", "advance"].includes(op)
    ? dest?.audience
        .map(
          (k) =>
            ({ user: "accounts", role: "access roles", group: "groups" })[k] ||
            k,
        )
        .join(", ")
    : "";
  const outcomes: Record<string, string> = {
    advance: `Task completed. ${name || "Person"} moved to “${dest?.name}” in ${f.name}.`,
    complete: `Flow completed. ${f.name}${name ? " for " + name : ""}.`,
    enrol: `${name || "Person"} joined ${f.name} at “${dest?.name}”.`,
    credit: `Marked “${credit?.name}” as complete.`,
    withdraw: `Withdrawn from ${f.name}.`,
    correct_previous: `Reopened the previous step in ${f.name}.`,
  };
  const buttons: Record<string, string> = {
    withdraw: "Withdraw",
    enrol: "Add to flow",
    complete: "Complete flow",
    advance: "Complete task",
  };
  dragging.value = undefined;
  ask(
    title + "?",
    (name ? name + " · " : "") +
      f.name +
      "\n" +
      (op === "complete" ? "This finishes the last task in this flow.\n" : "") +
      (c && owner(c).shared ? owner(c).label + ". " + sharedReminder + "\n" : "") +
      (audience
        ? "Notify eligible recipients from the selected " + audience + "."
        : "No notifications will be sent."),
    buttons[op] || "Confirm",
    (reason) => {
      opened.value = undefined;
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
            : http.post(root + "/" + f.id + "/enrolments", {
                ...shared,
                person,
              }),
        outcomes[op] || "Progress updated.",
        true,
      );
    },
    op === "correct_previous",
  );
}
function blank(): Step {
  return { name: "", instructions: "", actions: [], audience: [] };
}
async function edit(f?: Flow) {
  const stamp = generation;
  busy.value = true;
  error.value = "";
  try {
    const [opts, people] = await Promise.all([
      http.get(root + "/settings"),
      http.get(root + "/targets"),
    ]);
    if (stamp !== generation) return;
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
  } finally {
    busy.value = false;
  }
}
function lifecycle(f: Flow, action: string) {
  const run = () => {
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
      action === "duplicate"
        ? "Copy created in Drafts."
        : action === "archive"
          ? "Flow archived."
          : "Flow published.",
    );
  };
  if (action === "duplicate") return run();
  if (action === "publish")
    return ask(
      "Publish " + f.name + "?",
      f.steps
        .map(
          (s, i) =>
            i +
            1 +
            ". " +
            s.name +
            " · " +
            (s.audience.length
              ? "Notify by " + s.audience.join(", ")
              : "No notifications"),
        )
        .join("\n"),
      "Publish",
      run,
    );
  ask(
    "Archive " + f.name + "?",
    "New enrolments will stop. Active participants can still finish.",
    "Archive",
    run,
  );
}
function save() {
  const f = draft.value;
  if (!f) return;
  submit(
    () =>
      f.id
        ? http.put(root + "/" + f.id, definition(f))
        : http.post(root, definition(f)),
    f.state === "published"
      ? "Changes saved."
      : "Draft saved. Publish it when ready.",
  );
}
function saveDefaults() {
  submit(
    () => http.put(root + "/settings", defaults.value),
    "Defaults saved for new flows.",
  );
}
function dueLabel(c: Card) {
  return c.due ? (c.overdue ? "Overdue · " : "Due ") + date(c.due + "T12:00:00") : "No deadline";
}
function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}
const days = (c: Card) =>
  Math.floor((Date.now() - Date.parse(c.entered)) / 86400000);
</script>
<template>
<div :class="{'app-page':!personId}">
  <section
    class="flows"
    :class="{ panel: personId, compact: settings || draft }"
  >
    <FlowToast v-if="toast" v-bind="toast" @dismiss="toast = undefined" />
    <p role="status" v-if="message" :class="{ warn: warning }">{{ message }}</p>
    <p role="alert" v-if="error">
      {{ error }} <button v-if="!draft" @click="refresh">Reload</button>
    </p>
    <p v-if="loading" role="status">Loading flows…</p>
    <fieldset v-else :disabled="busy">
      <template v-if="personId">
        <header class="row split">
          <h3 class="row">
            <Icon name="flow" />Active flows
            <span class="count">{{ active.length }}</span>
          </h3>
          <button class="link" v-if="progress" @click="adding = !adding">
            <Icon :name="adding ? 'close' : 'plus'" />{{
              adding ? "Cancel" : "Add to flow"
            }}
          </button>
        </header>
        <div v-if="adding" class="chooser">
          <p v-if="!available.length">
            No other published flows are available.
          </p>
          <button
            v-for="f in available"
            :key="f.id"
            @click="command(f, personId)"
          >
            {{ f.name }} <Icon name="arrow" /> {{ f.steps[0].name }}
          </button>
        </div>
        <p v-if="!active.length && !error && !adding">
          This person has no active flows.
        </p>
        <article v-for="c in active" :key="c.id" class="progressRow row split">
          <div>
            <RouterLink
              :to="'/people/flows/' + c.flow + '?card=' + c.id"
              class="row"
              >{{ byId(c.flow).name }}<Icon name="arrow"
            /></RouterLink>
            <p>
              {{ byId(c.flow).steps.find((s) => s.id === c.step)?.name }} ·
              {{ c.credits.length + 1 }} of {{ byId(c.flow).steps.length }} ·
              Since {{ date(c.entered) }}
            </p>
            <div class="meter" aria-hidden="true">
              <span
                v-for="s in byId(c.flow).steps"
                :key="s.id"
                :class="{
                  done: c.credits.includes(s.id!),
                  now: s.id === c.step,
                }"
              />
            </div>
          </div>
          <button v-if="progress" class="primary" @click="command(byId(c.flow), personId, c)">
            <Icon name="check" /> Complete task
          </button>
        </article>
        <details v-if="history.length">
          <summary>Completed and withdrawn</summary>
          <p v-for="c in history" :key="c.id">
            {{ byId(c.flow)?.name }} · {{ c.status }} · {{ date(c.ended!) }}
          </p>
          <button v-if="hasMore" @click="more()">Load more</button>
        </details>
      </template>
      <form v-else-if="settings && defaults" @submit.prevent="saveDefaults">
        <RouterLink class="row crumb" to="/people/flows"
          ><Icon name="back" />People Flows</RouterLink
        >
        <h2>Flow settings</h2>
        <p class="intro">
          These defaults apply to new flows. You can change them in each flow’s
          editor.
        </p>
        <div class="surface">
          <FlowOptions v-model:options="defaults" />
          <div class="row end">
            <button
              type="button"
              :disabled="!changed"
              @click="defaults = JSON.parse(savedOptions)"
            >
              Reset changes</button
            ><button class="primary" :disabled="!changed">
              {{ busy ? "Saving…" : "Save defaults" }}
            </button>
          </div>
        </div>
      </form>
      <FlowEditor
        v-else-if="draft"
        :draft="draft"
        :busy="busy"
        :targets="targets"
        @cancel="
          draft = undefined;
          refresh();
        "
        @save="save"
      />
      <template v-else-if="myTasks">
        <header class="row split">
          <h2>My Tasks <span class="count">{{ tasks.length }}</span></h2>
          <RouterLink to="/people/flows">People Flows</RouterLink>
        </header>
        <p class="intro">Your tasks and shared tasks, earliest due first</p>
        <p v-if="!tasks.length && !error" class="empty">You have no outstanding tasks.</p>
        <article v-for="c in tasks" :key="c.id" class="surface listing taskItem" @click="openCard($event, c)">
          <div class="row split taskMeta">
            <RouterLink class="row" :to="{name:'people-flows', params:{flowId:c.flow}, query:{card:c.id}}"
              :aria-label="'Open ' + byId(c.flow).name + ' board'">
              <Icon name="flow" />{{ byId(c.flow).name }}<Icon name="arrow" />
            </RouterLink>
            <span :class="{late:c.overdue}">{{ dueLabel(c) }}</span>
          </div>
          <h3>{{ c.name }} · {{ byId(c.flow).steps.find(s => s.id === c.step)?.name }}</h3>
          <p class="preview">{{ byId(c.flow).steps.find(s => s.id === c.step)?.instructions }}</p>
          <strong class="owner" :class="{ shared: owner(c).shared }">{{ owner(c).label }}</strong>
          <p v-if="owner(c).shared" class="reminder">{{ sharedReminder }}</p>
          <div class="row split taskActions">
            <button class="link" @click="opened = c">Details &amp; comments</button>
            <button class="primary" v-if="progress" @click="command(byId(c.flow), c.person, c)"
              :aria-label="'Complete task for ' + c.name">
              <Icon name="check" /> Complete task
            </button>
          </div>
        </article>
      </template>
      <template v-else-if="flow">
        <RouterLink to="/people/flows" class="row crumb"
          ><Icon name="back" />All flows</RouterLink
        >
        <header class="row split">
          <div>
            <h2>{{ flow.name }}</h2>
            <p>{{ flow.description }}</p>
          </div>
          <div class="row">
            <button
              v-if="flow.state !== 'archived' && manage"
              @click="edit(flow)"
            >
              <Icon name="edit" />Edit flow
            </button>
            <button
              class="primary"
              v-if="progress && flow.state === 'published'"
              @click="
                adding = !adding;
                query = '';
              "
            >
              <Icon :name="adding ? 'close' : 'user'" />{{
                adding ? "Cancel" : "Add person"
              }}
            </button>
          </div>
        </header>
        <p v-if="flow.state === 'archived'" class="warn">
          Archived · Existing participants can still finish.
        </p>
        <div v-if="adding" class="surface chooser">
          <label
            >Enrol in {{ flow.steps[0].name
            }}<input
              type="search"
              placeholder="Find a person by name"
              v-model="query"
          /></label>
          <p v-if="finding">Searching…</p>
          <p v-else-if="query.trim() && !candidates.length">
            No matching people.
          </p>
          <button
            v-for="p in candidates"
            :key="p.id"
            @click="command(flow, p.id)"
          >
            {{ p.name }} · #{{ p.id }}
          </button>
        </div>
        <div class="row split toolbar">
          <label class="search"
            ><Icon name="search" /><input
              type="search"
              aria-label="Search board"
              placeholder="Search this board"
              v-model="search"
          /></label>
          <p>
            {{ total }} {{ search ? "matching" : "active" }} ·
            {{ flow.steps.length }} steps
          </p>
          <div class="modes" role="group" aria-label="Card display">
            <button :aria-pressed="compact" @click="setMode(true)">
              Compact
            </button>
            <button :aria-pressed="!compact" @click="setMode(false)">
              Detailed
            </button>
          </div>
        </div>
        <select
          class="narrow selector"
          v-model="selected"
          aria-label="Current step"
        >
          <option v-for="(s, i) in flow.steps" :key="s.id" :value="s.id">
            {{ s.name }} ({{ columns[i]?.count }})
          </option>
        </select>
        <p v-if="compact && progress" class="hint">
          Drag a card to advance or finish. On touchscreens, hold then drag.
          Press Enter to open a task or Space to advance it.
        </p>
        <div
          v-if="dragging && compact"
          ref="destination"
          class="dragTip destination"
          :class="{ over }"
          role="status"
          @dragover.prevent
          @drop.prevent="dropCard"
        >
          Drop here to
          {{
            nextStep(flow, dragging)
              ? "move to " + nextStep(flow, dragging)?.name
              : "complete flow"
          }}
        </div>
        <div v-else-if="dragging" class="dragTip" role="status">
          Move to {{ nextStep(flow, dragging)?.name }} only. Complete earlier
          steps first.
        </div>
        <div class="board" :class="{ dense: compact }">
          <section
            class="lane"
            v-for="(col, i) in columns"
            :key="col.step"
            :class="{
              hiddenLane: selected !== col.step,
              mutedLane: dragging && nextStep(flow, dragging)?.id !== col.step,
              drop: dragging && nextStep(flow, dragging)?.id === col.step,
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
            <header>
              <div class="row split">
                <h3 class="row">
                  <span class="dot" />{{ flow.steps[i]?.name }}
                </h3>
                <span class="count">{{ col.count }}</span>
              </div>
              <p>{{ flow.steps[i]?.instructions }}</p>
            </header>
            <p v-if="!col.count" class="empty">
              {{ search ? "No matches" : "No one in this step" }}
            </p>
            <article
              v-for="c in col.cards"
              :key="c.id"
              :id="'run-' + c.id"
              class="surface card"
              @click="openCard($event, c)"
              :class="{ highlight: String(c.id) === route.query.card }"
              :draggable="!assignment && progress && !busy && (compact || !!nextStep(flow, c))"
              @touchstart="startTouch($event, c)"
              @touchmove="touchMove"
              @touchend="finishTouch"
              @touchcancel="stopTouch"
              @contextmenu="
                compact && progress && origin && $event.preventDefault()
              "
              @dragstart="
                progress &&
                !busy &&
                (compact || nextStep(flow, c)) &&
                (dragging = c)
              "
              @dragend="dragging = undefined"
            >
              <button
                class="identity"
                type="button"
                :aria-label="'Open task and comments for ' + c.name"
                @click="opened = c"
                @keydown.space.exact="
                  compact &&
                  progress &&
                  !busy &&
                  ($event.preventDefault(), command(flow, c.person, c))
                "
                draggable="false"
              >
                <CachedImage
                  v-if="c.image && !failed.includes(c.id)"
                  class="avatar"
                  :src="getPersonImageUrl({ profileImage: { id: c.image } })"
                  @error="failed.push(c.id)"
                /><span v-else class="avatar">{{ initials(c.name) }}</span>
                <span
                  >{{ c.name
                  }}<small v-if="!compact" class="row" :title="date(c.entered)"
                    ><Icon name="clock" />{{
                      days(c) < 1
                        ? "Entered today"
                        : days(c) === 1
                          ? "1 day in step"
                          : days(c) + " days in step"
                    }}</small
                  ></span
                ></button>
              <span v-if="!compact || c.ownerKey || c.ownerName || c.assignee" class="owner" :class="{shared: owner(c).shared}">{{ owner(c).label }}</span>
              <div v-if="!compact" class="taskDetails">
                <small :class="{late:c.overdue}">{{ dueLabel(c) }}</small>
                <button class="link" @click="opened = c">Details &amp; comments</button>
                <form v-if="assignment?.card.id === c.id" @submit.prevent="saveAssignment">
                  <label>Assignee
                    <select v-model="assignment.assignee">
                      <option value="">Use step default</option>
                      <option v-for="t in targets" :key="t.key"
                        :value="t.key" :disabled="!(t.assignable ?? t.available)">{{ t.key.startsWith('group:') ? 'Group' : t.key.startsWith('role:') ? 'Role' : 'Account' }} · {{ t.name }}</option>
                    </select>
                  </label>
                  <label>Due date <input type="date" v-model="assignment.deadline" /></label>
                  <small>Leave blank to use the step deadline.</small>
                  <div class="row">
                    <button type="button" @click="assignment = undefined">Cancel</button>
                    <button class="primary" type="submit">Save</button>
                  </div>
                </form>
              </div>
              <template v-if="progress && !compact && assignment?.card.id !== c.id">
                <button
                  class="advance primary"
                  @click="command(flow, c.person, c)"
                  :aria-label="'Complete task for ' + c.name"
                >
                  <Icon name="check" /> Complete task
                </button>
                <details>
                  <summary>More actions</summary>
                  <button v-if="manage" @click="assign(c)">Edit assignee and due date</button>
                  <template v-if="flow.options.flexible"
                    ><button
                      v-for="s in flow.steps.filter(
                        (s) => s.id !== c.step && !c.credits.includes(s.id!),
                      )"
                      :key="s.id"
                      @click="command(flow, c.person, c, 'credit', s)"
                    >
                      Mark {{ s.name }} as complete
                    </button></template
                  >
                  <button
                    v-if="
                      manage && flow.options.corrections && c.credits.length
                    "
                    @click="command(flow, c.person, c, 'correct_previous')"
                  >
                    Reopen last completed step
                  </button>
                  <button
                    class="danger"
                    @click="command(flow, c.person, c, 'withdraw')"
                  >
                    Withdraw
                  </button>
                </details></template
              >
            </article>
            <button v-if="col.count > col.cards.length" @click="more(col.step)">
              Load more
            </button>
          </section>
        </div>
      </template>
      <template v-else-if="!route.params.flowId && !settings">
        <header class="row split">
          <h2>People Flows</h2>
          <RouterLink v-if="view" class="button" to="/people/my-tasks">My Tasks</RouterLink>
          <div v-if="manage" class="row">
            <RouterLink class="button" to="/settings/people-flows"
              ><Icon name="sliders" />Settings</RouterLink
            ><button class="primary" @click="edit()">
              <Icon name="plus" />Create flow
            </button>
          </div>
        </header>
        <nav class="filters" aria-label="Flow status">
          <button
            v-for="state in states"
            :key="state"
            :aria-pressed="filter === state"
            @click="filter = state"
          >
            {{ filters[state] }}
            <span class="count">{{
              flows.filter((f) => f.state === state).length
            }}</span>
          </button>
        </nav>
        <p v-if="!error && !listed.length" class="empty">
          {{
            filter === "draft"
              ? "No drafts yet."
              : filter === "archived"
                ? "No archived flows."
                : "No published flows yet."
          }}
        </p>
        <article class="surface listing" v-for="f in listed" :key="f.id">
          <div class="row split">
            <h3>{{ f.name }}</h3>
            <span class="pill live" v-if="view && f.state !== 'draft'"
              >{{ f.count }} active</span
            >
          </div>
          <p>{{ f.description }}</p>
          <div class="row sequence">
            <span v-for="(s, i) in f.steps" :key="s.id" class="row"
              ><Icon v-if="i" name="arrow" />{{ s.name }}</span
            >
          </div>
          <div class="row split bottom">
            <div class="row" v-if="manage">
              <button
                class="link"
                v-if="f.state !== 'archived'"
                @click="edit(f)"
              >
                <Icon name="edit" />Edit</button
              ><button class="link" @click="lifecycle(f, 'duplicate')">
                Duplicate</button
              ><button
                v-if="f.state !== 'archived'"
                class="link danger"
                @click="lifecycle(f, 'archive')"
              >
                Archive
              </button>
            </div>
            <button
              v-if="manage && f.state === 'draft'"
              class="primary"
              @click="lifecycle(f, 'publish')"
            >
              Publish
            </button>
            <RouterLink
              class="button primary"
              v-if="view && f.state !== 'draft'"
              :to="'/people/flows/' + f.id"
              >Open board <Icon name="arrow"
            /></RouterLink>
          </div>
        </article>
      </template>
    </fieldset>
    <FlowTaskDialog
      v-if="opened && byId(opened.flow)"
      :key="opened.id"
      :card="opened"
      :flow="byId(opened.flow)"
      :user-id="accessIdentity?.user.id"
      :due="dueLabel(opened)"
      :can-complete="progress && !busy"
      @complete="completeOpened"
      @close="opened = undefined"
    />
    <dialog
      class="confirmation"
      ref="dialog"
      v-if="pending"
      @cancel="pending = undefined"
      :aria-label="pending.title"
    >
      <form @submit.prevent="confirmAction">
        <h3>{{ pending.title }}</h3>
        <p>{{ pending.detail }}</p>
        <label v-if="pending.reason"
          >Correction reason<textarea
            maxlength="500"
            required
            v-model="reason"
          />
        </label>
        <div class="row end">
          <button type="button" @click="pending = undefined">Cancel</button
          ><button class="primary" :disabled="pending.reason && !reason.trim()">
            {{ pending.button }}
          </button>
        </div>
      </form>
    </dialog>
  </section>
</div>
</template>
<style scoped src="./flows.css"></style>
<style scoped>
.late { color: #ae3125; font-weight: 700; }
.taskDetails, .taskDetails form { display:grid; gap: .5rem; min-width:0; }
.taskDetails select, .taskDetails input { width:100%; min-width:0; }

.flows {
  --brand: #076b98;
  color: #1f3651;
  padding: 24px;
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.compact {
  max-width: 1140px;
  margin: auto;
}
.panel {
  background: white;
  padding: 16px 20px;
  border: 1px solid #dee7ef;
  border-radius: 12px;
}
.panel header {
  margin-bottom: 8px;
}
.progressRow {
  padding: 15px 0 6px;
  border-top: 1px solid #e3eaf1;
}
.meter {
  display: flex;
  gap: 4px;
  margin: 9px 0;
}
.meter span {
  flex: 1;
  height: 5px;
  border-radius: 8px;
  background: #dae4ee;
}
.meter .done {
  background: #19856b;
}
.meter .now {
  background: #2c92c6;
}
.crumb {
  margin-bottom: 12px;
  width: fit-content;
  font-size: 13px;
}
.intro,
header p,
.listing p {
  margin: 5px 0;
}
.intro {
  margin-bottom: 22px;
}
.end {
  justify-content: flex-end;
  margin-top: 18px;
}
.chooser {
  margin: 12px 0;
  max-height: 320px;
  overflow: auto;
}
.chooser button {
  margin: 6px 6px 0 0;
}
.filters {
  display: flex;
  gap: 12px;
  border-bottom: 1px solid #d8e3ed;
  margin: 18px 0;
  overflow-x: auto;
}
.filters button {
  color: #556a81;
  border-radius: 0;
  background: none;
  border: none;
  border-bottom: 3px solid transparent;
  padding: 11px 4px;
  flex: none;
}
.filters [aria-pressed="true"] {
  color: var(--brand);
  border-color: var(--brand);
}
.filters [aria-pressed="true"] span {
  background: #dceef9;
  color: #005985;
}
.listing {
  margin-bottom: 16px;
}
.sequence {
  margin: 18px 0;
  color: #385878;
  font-weight: 550;
}
.sequence svg {
  color: #8b9eb2;
}
.bottom {
  border-top: 1px solid #e4ebf0;
  padding-top: 14px;
}
.toolbar {
  margin: 20px 0 15px;
}
.search {
  position: relative;
  width: min(100%, 320px);
}
.search svg {
  position: absolute;
  top: 13px;
  left: 13px;
  color: #62798f;
}
.search input[type="search"] {
  padding-left: 39px;
  margin: 0;
}
.selector {
  margin-bottom: 14px;
}
.board {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  align-items: stretch;
  padding-bottom: 12px;
}
.lane {
  flex: 1 0 268px;
  min-height: 310px;
  background: #ebf1f6;
  padding: 14px;
  border-radius: 14px;
  --accent: #1684ae;
}
.lane:nth-child(4n + 2) {
  --accent: #967025;
}
.lane:nth-child(4n + 3) {
  --accent: #6362b8;
}
.lane:nth-child(4n) {
  --accent: #18866e;
}
.lane header {
  padding: 3px 3px 0;
  min-height: 84px;
}
.lane header p {
  font-size: 13px;
}
.lane .count {
  background: white;
}
.dot {
  width: 9px;
  height: 9px;
  background: var(--accent);
  border-radius: 50%;
}
.card {
  padding: 15px;
  margin-bottom: 12px;
}
.card[draggable="true"] {
  cursor: grab;
}
.taskItem, .card { cursor: pointer; }
.taskItem:hover { border-color: #a0bed0; }
.taskMeta { margin-bottom: 12px; font-size: 13px; color: #536980; }
.taskMeta a { gap: 6px; }
.taskMeta svg { width: 15px; height: 15px; }
.taskActions { border-top: 1px solid #e3eaf1; padding-top: 12px; margin-top: 10px; }
.taskActions button.link, .taskDetails button.link {
  padding-inline: 0;
  justify-self: start;
  font-size: 13px;
}
.taskActions button.link:hover, .taskDetails button.link:hover { text-decoration: underline; background: none; }
.taskItem .reminder { font-size: 13px; margin-top: 0; }
@media (max-width: 410px) {
  .taskActions button.primary { padding-inline: 10px; }
  .taskActions button.primary svg { display: none; }
}
@media (max-width: 350px) {
  .taskActions { justify-content: center; }
  .taskActions button.primary { width: 100%; }
}
.owner {
  display: inline-block;
  background: #e4f4f0;
  color: #116653;
  font-weight: 650;
  font-size: 12px;
  border-radius: 6px;
  padding: 3px 7px;
  margin: 6px 0;
}
.owner.shared { color: #804806; background: #fff1d6; }
.preview { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
button.identity {
  padding: 0;
  min-height: 0;
  border: none;
  width: 100%;
  text-align: left;
  justify-content: flex-start;
  display: flex;
  align-items: center;
  color: #1b3552;
  gap: 11px;
  font-size: 15px;
}
.identity small {
  gap: 4px;
  margin-top: 3px;
}
.identity svg {
  width: 14px;
  height: 14px;
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 41px;
  height: 41px;
  border-radius: 50%;
  background: #dff0fa;
  color: #145e8c;
  font-size: 14px;
  object-fit: cover;
}
.card:nth-child(odd) .avatar {
  background: #dff3ed;
  color: #155f56;
}
.advance {
  width: 100%;
  margin-top: 6px;
}
details {
  margin-top: 10px;
}
details button {
  margin-top: 6px;
  width: 100%;
}
.card summary {
  font-size: 13px;
  color: #536b82;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
}
.card summary::after {
  content: "";
  border-right: 1.5px solid;
  border-bottom: 1.5px solid;
  width: 6px;
  height: 6px;
  transform: rotate(45deg);
  margin: 0 6px 3px;
}
.card details[open] summary::after { transform: rotate(225deg); }
.modes {
  display: flex;
  padding: 3px;
  gap: 2px;
  background: #e5edf4;
  border-radius: 10px;
}
.modes button {
  min-height: 35px;
  padding: 7px 13px;
  background: transparent;
  border: 0;
}
.modes [aria-pressed="true"] {
  background: white;
  color: var(--brand);
  box-shadow: 0 1px 4px #15263822;
}
.dense .card {
  padding: 8px 11px;
  margin-bottom: 6px;
  border-radius: 9px;
}
.dense .avatar {
  width: 31px;
  height: 31px;
  font-size: 12px;
}
.dense .identity {
  font-size: 14px;
}
.dense .card[draggable="true"] .identity {
  cursor: grab;
  user-select: none;
  -webkit-touch-callout: none;
}
.dense .avatar {
  pointer-events: none;
}
.hint {
  margin: 0 0 12px;
  font-size: 13px;
}
.destination {
  left: 50%;
  transform: translateX(-50%);
  width: min(90vw, 380px);
  text-align: center;
  border: 2px dashed white;
  min-height: 60px;
  display: grid;
  place-items: center;
}
.destination:hover,
.destination.over {
  background: #076b98;
}
.dragTip {
  position: fixed;
  bottom: 20px;
  background: #1d3850;
  color: white;
  padding: 12px;
  border-radius: 8px;
  z-index: 20;
}
.highlight,
.drop {
  outline: 2px solid #138693;
  outline-offset: -2px;
}
.mutedLane {
  opacity: 0.55;
}
.empty {
  text-align: center;
  padding: 28px 10px;
  border: 1px dashed #b9cad9;
  border-radius: 10px;
}
.confirmation {
  position: fixed;
  inset: 0;
  margin: auto;
  background: white;
  color: inherit;
  width: min(440px, 92vw);
  border: none;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 12px 70px #1235;
}
.confirmation::backdrop {
  background: #11263d66;
}
.confirmation p {
  margin: 12px 0;
  white-space: pre-line;
}
[role="status"]:not(.warn) {
  margin-bottom: 12px;
  background: #e2f6ef;
  color: #12654d;
  padding: 10px;
  border-radius: 9px;
}
@media (max-width: 760px) {
  .flows {
    padding: 14px;
  }
  .hiddenLane {
    display: none;
  }
  .lane {
    flex-basis: 100%;
  }
  .lane header {
    min-height: 0;
    margin-bottom: 14px;
  }
  .filters {
    gap: 6px;
  }
  .filters button {
    font-size: 13px;
    gap: 3px;
  }
  .count {
    padding: 3px 6px;
  }
  .search {
    width: 100%;
  }
  .bottom > .button,
  .progressRow button {
    width: 100%;
  }
}
</style>
