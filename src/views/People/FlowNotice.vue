<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { inject, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { AxiosInstance } from "axios";

type StepNotice = {
  person: string;
  flow: string;
  step: string;
  instructions: string;
  due: string | null;
};
const http = inject<AxiosInstance>("axios")!;
const route = useRoute();
const detail = ref<StepNotice>();
const error = ref("");
watch(() => route.params.entryId, async (id, _, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  detail.value = undefined;
  error.value = "";
  try {
    const { data } = await http.get<StepNotice>("/people-flow-notices/" + encodeURIComponent(String(id)), {
      signal: controller.signal,
    });
    if (!controller.signal.aborted) detail.value = data;
  } catch {
    if (!controller.signal.aborted) error.value = tr('This step is unavailable. It may have ended or your access may have changed.');
  }
}, { immediate: true });
</script>

<template>
  <section class="app-page" aria-live="polite">
    <article v-if="detail" class="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <p class="text-sm font-semibold text-sky-800">{{ detail.flow }} {{ tr('· Read only') }}</p>
      <h1 class="mt-2 text-2xl font-bold text-slate-900">{{ detail.step }}</h1>
      <p class="mt-1 text-lg">{{ detail.person }}</p>
      <p v-if="detail.due" class="mt-3">{{ tr('Due') }} {{ new Date(detail.due + 'T12:00:00').toLocaleDateString(formatLocale, { dateStyle: 'medium' }) }}</p>
      <p class="mt-4 whitespace-pre-wrap break-words">{{ detail.instructions }}</p>
    </article>
    <p v-else>{{ error || tr('Loading step…') }}</p>
  </section>
</template>
