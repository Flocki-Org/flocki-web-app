<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, nextTick, ref, onMounted, onUnmounted, watch } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";
import NotificationRulesView from "../NotificationRulesView.vue";
import FlowOptions from "./FlowOptions.vue";
import Icon from "./FlowIcon.vue";
import type { Flow, Step } from "@/api/peopleFlows";
const props = defineProps<{
  draft: Flow;
  targets: { key: string; name: string; available: boolean; assignable?: boolean }[];
  busy: boolean;
}>();
const emit = defineEmits<{ save: []; cancel: [] }>();
// Parent passes a detached editing copy. The persisted list stays intact until save succeeds.
const f = props.draft;
const before = JSON.stringify(f);
const dirty = computed(() => JSON.stringify(f) !== before);
function discard() {
  return !dirty.value || window.confirm(tr('Discard your unsaved changes?'));
}
onBeforeRouteLeave(discard);
onBeforeRouteUpdate(discard);
function warn(e: BeforeUnloadEvent) {
  if (dirty.value) {
    e.preventDefault();
    e.returnValue = true;
  }
}
onMounted(() => window.addEventListener("beforeunload", warn));
onUnmounted(() => window.removeEventListener("beforeunload", warn));
const current = ref(0),
  drag = ref(-1),
  error = ref("");
const stage = ref<HTMLElement>();
const step = computed(() => f.steps[current.value]);
const nameInput = ref<HTMLInputElement>(),
  flowName = ref<HTMLInputElement>();
const types = { user: "Account", group: "Group" } as const;
const kind = (key: string) => key.split(":")[0] as keyof typeof types;
function audience(s: Step) {
  return s.id ? s.audience.join(", ") : s.rules?.length ? s.rules.length + " rules" : "";
}
function navigate(i: number) {
  select(i);
  nextTick(() => stage.value?.scrollIntoView({ block: "nearest" }));
}
function select(i: number) {
  current.value = i;
  error.value = "";
}
function move(from: number, to: number) {
  if (
    f.locked ||
    from < 0 ||
    from >= f.steps.length ||
    to < 0 ||
    to >= f.steps.length
  )
    return;
  f.steps.splice(to, 0, f.steps.splice(from, 1)[0]);
  select(to);
}
async function add() {
  f.steps.push({ name: "", instructions: "", actions: [], audience: [] });
  select(f.steps.length - 1);
  await nextTick();
  nameInput.value?.focus();
}
function remove() {
  if (
    !confirm(
      tr('Remove ') + (step.value.name || "this step") + " and its notifications?",
    )
  )
    return;
  f.steps.splice(current.value, 1);
  select(Math.min(current.value, f.steps.length - 1));
}
watch(f, () => (error.value = ""));
async function save() {
  if (!f.name.trim()) {
    error.value = tr('Give the flow a name.');
    flowName.value?.focus();
    return;
  }
  for (const [i, s] of f.steps.entries()) {
    if (!s.name.trim()) {
      select(i);
      error.value = tr('Name step ') + (i + 1) + " before saving.";
      await nextTick();
      nameInput.value?.focus();
      return;
    }
  }
  emit("save");
}
</script>
<template>
  <div class="editor">
    <form id="flow-definition" @submit.prevent="save">
    <header class="row split">
      <div class="row">
        <button
          class="icon"
          type="button"
          :aria-label="tr('Close editor')"
          @click="discard() && emit('cancel')"
        >
          <Icon name="back" />
        </button>
        <h2>{{ f.id ? tr('Edit flow') : tr('New flow') }}</h2>
        <span class="pill" :class="{ live: f.state === 'published' }">{{
          f.state === "published" ? tr('Published') : tr('Draft')
        }}</span>
      </div>
      <div class="row wide">
        <button type="button" @click="discard() && emit('cancel')">
          {{ tr('Cancel') }}</button
        ><button form="flow-definition" type="submit" class="primary">
          <Icon name="check" />{{
            busy
              ? tr('Saving…')
              : f.state === "published"
                ? tr('Save changes')
                : tr('Save draft')
          }}
        </button>
      </div>
    </header>
    <div class="surface details">
      <label
        >{{ tr('Flow name') }}<input
          ref="flowName"
          v-model="f.name"
          maxlength="120"
          :placeholder="tr('e.g. Visitor follow-up')"
      /></label>
      <label
        >{{ tr('Description') }} <small>{{ tr('Optional') }}</small
        ><input
          v-model="f.description"
          maxlength="2000"
          :placeholder="tr('What is this flow for?')"
      /></label>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    </form>
    <div class="workspace">
      <aside>
        <div class="row split">
          <h3>
            {{ tr('Steps') }} <span class="count">{{ f.steps.length }}</span>
          </h3>
          <button
            v-if="!f.locked"
            class="link"
            type="button"
            @click="add"
            :disabled="f.steps.length >= 100"
          >
            <Icon name="plus" />{{ tr('Add step') }}
          </button>
        </div>
        <div class="rail">
          <button
            type="button"
            v-for="(s, i) in f.steps"
            :key="i"
            :aria-current="i === current ? 'step' : undefined"
            :draggable="!f.locked"
            @dragstart="drag = i"
            @dragend="drag = -1"
            @dragover.prevent
            @drop.prevent="move(drag, i)"
            @click="select(i)"
          >
            <Icon v-if="!f.locked" name="grip" /><span class="number">{{
              i + 1
            }}</span>
            <span class="stepTitle"
              >{{ s.name || tr('Untitled step')
              }}<small v-if="audience(s)"
                ><Icon name="bell" />{{ audience(s) }}</small
              ></span
            >
          </button>
        </div>
        <select
          class="narrow"
          :aria-label="tr('Select step')"
          :value="current"
          @change="select(Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="(s, i) in f.steps" :key="i" :value="i">
            {{ i + 1 }}. {{ s.name || tr('Untitled step') }}
          </option>
        </select>
        <p v-if="f.locked" class="note">
          <Icon name="lock" />{{ tr('Enrolment has started. Duplicate this flow to rename or reorder steps.') }}
        </p>
        <p v-else-if="f.steps.length > 1" class="note wide">
          {{ tr('Drag steps to reorder or use the arrows.') }}
        </p>
      </aside>
      <section class="surface stage" ref="stage">
        <div class="row split">
          <h3>
            {{ tr('Step') }} {{ current + 1 }}
            <span class="muted">{{ tr('of') }} {{ f.steps.length }}</span>
          </h3>
          <div class="row tools" v-if="!f.locked">
            <button
              type="button"
              class="icon"
              :aria-label="tr('Move up')"
              :title="tr('Move up')"
              :disabled="current === 0"
              @click="move(current, current - 1)"
            >
              <Icon name="up" />
            </button>
            <button
              type="button"
              class="icon"
              :aria-label="tr('Move down')"
              :title="tr('Move down')"
              :disabled="current === f.steps.length - 1"
              @click="move(current, current + 1)"
            >
              <Icon name="down" />
            </button>
            <button
              type="button"
              class="icon danger"
              :aria-label="tr('Remove step')"
              :title="tr('Remove step')"
              :disabled="f.steps.length === 1"
              @click="remove"
            >
              <Icon name="trash" />
            </button>
          </div>
        </div>
        <label
          >{{ tr('Step name') }}<input
            ref="nameInput" form="flow-definition"
            v-model="step.name"
            maxlength="120"
            :disabled="f.locked"
            :placeholder="tr('e.g. Welcome call')"
        /></label>
        <label
          >{{ tr('Instructions') }} <small>{{ tr('Optional · shown on the board') }}</small
          ><textarea
            v-model="step.instructions"
            maxlength="4000"
            rows="2"
            :placeholder="tr('What should the team do at this step?')"
          />
        </label>
        <label>{{ tr('Default assignee') }}
          <select v-model="step.owner">
            <option :value="step.owner == null ? step.owner : null">{{ tr('Unassigned') }}</option>
            <option v-for="t in targets.filter(t => kind(t.key) in types)" :key="t.key"
              :value="t.key" :disabled="!(t.assignable ?? t.available)">{{ types[kind(t.key)] }} · {{ t.name }}</option>
          </select>
        </label>
        <label>{{ tr('Due after (days)') }}
          <input form="flow-definition" type="number" min="0" max="3650" step="1" v-model.number="step.dueDays" :placeholder="tr('No deadline')" />
        </label>
        <p>{{ tr('Use 0 for the day of entry. Defaults also apply to current cards unless overridden.') }}</p>
        <NotificationRulesView :key="step.id ?? 'new-' + current" :step-id="step.id ?? 0"
          v-model:staged="step.rules" />
        <div class="row split pager" v-if="f.steps.length > 1">
          <button
            type="button"
            class="link"
            :disabled="!current"
            @click="navigate(current - 1)"
          >
            <Icon name="back" />{{ tr('Previous') }}
          </button>
          <button
            type="button"
            class="link"
            :disabled="current === f.steps.length - 1"
            @click="navigate(current + 1)"
          >
            {{ tr('Next step') }}<Icon name="arrow" />
          </button>
        </div>
      </section>
    </div>
    <details class="surface rules">
      <summary>
        <Icon name="sliders" />{{ tr('Flow settings') }}
        <small
          >{{ f.options.flexible ? tr('Flexible') : tr('Strict') }} {{ tr('order ·') }}
          {{ f.options.repeat ? tr('Repeats allowed') : tr('One run only') }}</small
        ><Icon name="down" />
      </summary>
      <FlowOptions v-model:options="f.options" :locked="f.locked" />
    </details>

    <div class="row narrow footer">
      <button type="button" @click="discard() && emit('cancel')">{{ tr('Cancel') }}</button
      ><button form="flow-definition" type="submit" class="primary">
        {{
          busy
            ? tr('Saving…')
            : f.state === "published"
              ? tr('Save changes')
              : tr('Save draft')
        }}
      </button>
    </div>
  </div>
</template>
<style scoped src="./flows.css"></style>
<style scoped>
label > small {
  margin-left: 5px;
}
.stage input:disabled {
  opacity: 1;
  background: #f2f6f9;
  color: #53677c;
}
.stage {
  scroll-margin-top: 85px;
}
.editor :is(input, textarea) {
  scroll-margin-bottom: 90px;
}

.details {
  display: grid;
  grid-template-columns: minmax(180px, 2fr) 3fr;
  gap: 18px;
  margin: 20px 0;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(220px, 29%) 1fr;
  align-items: start;
  gap: 24px;
}
aside {
  padding: 6px 0;
}
.rail {
  display: grid;
  gap: 6px;
  margin-top: 12px;
  max-height: 55vh;
  overflow: auto;
}
.rail button {
  justify-content: start;
  padding: 12px 10px;
  text-align: left;
  background: transparent;
  border-color: transparent;
  min-height: 59px;
}
.rail button:hover {
  background: white;
}
.rail button[aria-current] {
  background: #e5f3fa;
  border-color: #a7d3e9;
  color: #005c86;
}
.number {
  display: grid;
  place-items: center;
  border: 1px solid #d4e0ea;
  background: white;
  border-radius: 50%;
  width: 30px;
  height: 30px;
  flex: none;
}
[aria-current] .number {
  background: var(--brand);
  border-color: transparent;
  color: white;
}
.stepTitle {
  flex: 1;
  min-width: 0;
}
.stepTitle small {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 3px;
}
.stepTitle svg,
.chip svg {
  width: 14px;
  height: 14px;
}
.note {
  display: flex;
  gap: 8px;
  font-size: 13px;
  margin: 15px 6px;
}
.stage > label {
  margin-top: 16px;
}
.pager {
  border-top: 1px solid #e2e9f0;
  margin-top: 20px;
  padding-top: 13px;
}
.rules summary {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.rules summary svg:last-child {
  margin-left: auto;
}
.rules[open] summary svg:last-child {
  transform: rotate(180deg);
}
@media (max-width: 760px) {
  .workspace,
  .details {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .rail {
    display: none;
  }
  aside select {
    margin-top: 6px;
  }
  .footer {
    position: sticky;
    bottom: 0;
    background: #f7fafc;
    padding: 12px 0;
    justify-content: flex-end;
  }
  .rules small {
    order: 3;
    width: 100%;
  }
}
</style>
