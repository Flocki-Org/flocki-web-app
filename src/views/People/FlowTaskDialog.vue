<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, inject, onMounted, ref } from "vue";
import Icon from "./FlowIcon.vue";
import type { AxiosInstance } from "axios";
import {
  sharedReminder,
  taskOwner,
  type Card,
  type Flow,
} from "@/api/peopleFlows";

type Comment = {
  id: number;
  at: string;
  author: string;
  step: string;
  body: string;
};
type Page = {
  items: Comment[];
  more: boolean;
  writable: boolean;
  slack?: boolean;
  version: number;
};
const props = defineProps<{
  card: Card;
  flow: Flow;
  userId?: number;
  due: string;
  canComplete: boolean;
}>();
const emit = defineEmits<{ close: []; complete: [] }>();
const http = inject<AxiosInstance>("axios")!;
const endpoint = "/people-flow-enrolments/" + props.card.id + "/comments";
const dialog = ref<HTMLDialogElement>();
const step = computed(() =>
  props.flow.steps.find((s) => s.id === props.card.step),
);
const owner = computed(() => taskOwner(props.card, props.userId));
const comments = ref<Comment[]>([]);
const share = ref(false), available = ref(false);
const draft = ref("");
const loading = ref(false);
const posting = ref(false);
const more = ref(false);
const writable = ref(false);
const stale = ref(false);
const loadFailed = ref(false);
const postFailed = ref(false);

async function load() {
  if (loading.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    const before = comments.value.at(-1)?.id;
    const { data } = await http.get<Page>(endpoint, { params: { before } });
    stale.value = data.version !== props.card.version;
    writable.value = data.writable && !stale.value;
    available.value = !!data.slack;
    comments.value.push(...data.items);
    more.value = data.more;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}
async function post() {
  const body = draft.value.trim();
  if (!body || !writable.value || posting.value || loading.value) return;
  posting.value = true;
  postFailed.value = false;
  try {
    const { data } = await http.post<Comment>(endpoint, {
      body,
      ...(available.value && share.value ? { share_slack: true } : {}),
      version: props.card.version,
    });
    comments.value.unshift(data);
    share.value = false;
    draft.value = "";
  } catch (error) {
    const status = (error as { response?: { status?: number } }).response
      ?.status;
    if (status === 409 || status === 403) {
      stale.value = true;
      writable.value = false;
    } else postFailed.value = true;
  } finally {
    posting.value = false;
  }
}
function close() {
  if (
    posting.value ||
    (draft.value.trim() && !confirm(tr('Discard your unsent comment?')))
  )
    return;
  dialog.value?.close();
  emit("close");
}
onMounted(() => {
  dialog.value?.showModal();
  load();
});
</script>
<template>
  <dialog ref="dialog" aria-labelledby="task-title" @cancel.prevent="close">
    <header>
      <div>
        <small>{{ flow.name }}</small>
        <h2 id="task-title">{{ step?.name }}</h2>
        <RouterLink :to="'/people/' + card.person"
          >{{ card.name }} {{ tr('· View profile') }}</RouterLink
        >
      </div>
      <button
        type="button"
        class="close"
        :aria-label="tr('Close task')"
        :disabled="posting"
        @click="close"
      >
        <Icon name="close" />
      </button>
    </header>
    <section>
      <div class="metadata">
        <strong :class="{ shared: owner.shared }">{{ owner.label }}</strong>
        <span :class="{ late: card.overdue }">{{ due }}</span>
      </div>
      <p v-if="owner.shared" class="hint">{{ sharedReminder }}</p>
      <h3>{{ tr('Task instructions') }}</h3>
      <p class="body">
        {{ step?.instructions || tr('No instructions provided.') }}
      </p>
      <details v-if="flow.description">
        <summary>{{ tr('Flow description') }}</summary>
        <p class="body">{{ flow.description }}</p>
      </details>
      <h3>{{ tr('Comments') }} <small>{{ tr('Newest first') }}</small></h3>
      <p v-if="stale" role="alert">
        {{ tr('This task or your access has changed. Refresh the page before commenting.') }}
      </p>
      <form v-if="writable || draft" @submit.prevent="post">
        <textarea
          v-model="draft"
          :disabled="posting"
          :aria-label="tr('Add a comment')"
          maxlength="4000"
          rows="3"
          :placeholder="tr('Add a comment…')"
        ></textarea>
        <label v-if="available"><input type="checkbox" v-model="share" /> {{ tr('Also share with the linked Slack channel') }}</label>
        <p v-if="postFailed" role="alert">
          {{ tr('Couldn’t post your comment. Please try again.') }}
        </p>
        <button
          type="submit"
          :disabled="!writable || !draft.trim() || posting || loading"
        >
          {{ posting ? tr('Posting…') : tr('Post comment') }}
        </button>
      </form>
      <div aria-live="polite">
        <p v-if="!comments.length && !loading && !loadFailed">
          {{ tr('No comments yet.') }}
        </p>
        <article v-for="item in comments" :key="item.id">
          <strong>{{ item.author }}</strong>
          <small
            >{{ item.step }} ·
            <time :datetime="item.at">{{
              new Date(item.at).toLocaleString(formatLocale)
            }}</time></small
          >
          <p class="body">{{ item.body }}</p>
        </article>
      </div>
      <p v-if="loading">{{ tr('Loading comments…') }}</p>
      <p v-if="loadFailed" role="alert">{{ tr('Couldn’t load comments.') }}</p>
      <button
        v-if="(more || loadFailed) && !loading"
        :disabled="posting"
        @click="load"
      >
        {{ loadFailed ? tr('Retry') : tr('Older comments') }}
      </button>
    </section>
    <footer v-if="canComplete && !stale">
      <small v-if="draft.trim()"
        >{{ tr('Post or clear your comment before completing the task.') }}</small
      >
      <button
        type="button"
        :disabled="posting || loading || !!draft.trim()"
        @click="emit('complete')"
      >
        <Icon name="check" /> {{ tr('Complete task') }}
      </button>
    </footer>
  </dialog>
</template>
<style scoped>
dialog[open] {
  display: flex;
  flex-direction: column;
}
section {
  overflow-y: auto;
}
header {
  overflow-y: auto;
  max-height: 30dvh;
}
footer {
  flex: none;
}
dialog {
  width: min(600px, 94vw);
  max-height: 90dvh;
  margin: auto;
  border: 0;
  border-radius: 16px;
  padding: 0;
  background: white;
  color: #18354e;
  overflow-wrap: anywhere;
  line-height: 1.5;
  box-shadow: 0 18px 64px #10293938;
}
dialog::backdrop {
  background: #132c46a1;
}
header,
section {
  padding: 20px 24px;
}
header,
.metadata {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
header {
  background: #f3f8fc;
  border-bottom: 1px solid #dae6ee;
}
.metadata {
  flex-wrap: wrap;
  align-items: center;
}
.metadata strong {
  background: #e4f4f0;
  color: #116653;
  border-radius: 8px;
  padding: 5px 10px;
}
.metadata .shared {
  background: #fff1d6;
  color: #804806;
}
.hint,
small {
  color: #506983;
}
.late,
[role="alert"] {
  color: #a52b23;
}
h2 {
  font-size: 21px;
  margin: 3px 0;
}
h3 {
  margin: 22px 0 8px;
  font-size: 16px;
}
small {
  font-size: 13px;
  font-weight: 400;
}
.body {
  white-space: pre-wrap;
  margin: 6px 0 12px;
}
button,
textarea {
  font: inherit;
  border: 1px solid #c7d6e1;
  border-radius: 8px;
  padding: 8px 12px;
  background: white;
  color: #14577c;
}
button,
summary {
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
textarea {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  color: inherit;
}
header a {
  color: #076b98;
  text-decoration: none;
}
header a:hover {
  text-decoration: underline;
}
button.close {
  flex: none;
  border: 0;
  background: transparent;
  width: 40px;
  height: 40px;
}
button:hover:not(:disabled) {
  background: #edf6fc;
}
footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;

  border-top: 1px solid #dae6ee;
  background: white;
  padding: 12px 24px;
}
footer button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: none;
  font-weight: 600;
  background: #076b98;
  color: white;
  border: 0;
}
footer button:hover:not(:disabled) {
  background: #055478;
}
@media (max-width: 480px) {
  header,
  section,
  footer {
    padding: 14px 16px;
  }
  footer {
    flex-direction: column;
    align-items: stretch;
  }
  footer button {
    justify-content: center;
  }
  textarea {
    font-size: 16px;
  }
}
form button {
  margin: 6px 0 12px;
}
article {
  border-top: 1px solid #e0e9f0;
  padding: 13px 0;
}
article small {
  display: block;
}
</style>
