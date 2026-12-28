<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, ref } from 'vue'
import { rostersApi, type DutyOption } from '@/api/rosters'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const entries = ref<DutyOption[]>([])
const loading = ref(true)
const failed = ref(false)
async function load() {
  loading.value = true
  failed.value = false
  try { entries.value = await rostersApi.list() }
  catch { failed.value = true }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <div class="app-page">
  <div class="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-6">
    <header>
      <p class="text-xs font-semibold uppercase tracking-widest text-sky-700">{{ tr('Ministries') }}</p>
      <h1 class="mt-1 text-3xl font-semibold text-slate-900">{{ tr('Rosters') }}</h1>
      <p class="mt-1 text-sm text-slate-600">{{ tr('Plan upcoming service and standalone duties by ministry.') }}</p>
    </header>
    <LoadingIndicator v-if="loading" :label="tr('Loading ministry rosters…')" />
    <p v-else-if="failed" class="text-sm text-red-700" role="alert">{{ tr('Could not load your rosters.') }} <button type="button" class="underline" @click="load">{{ tr('Try again') }}</button></p>
    <p v-else-if="!entries.length" class="app-empty-state">{{ tr('No ministry rosters available.') }}</p>
    <ul v-else class="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <li v-for="entry in entries" :key="entry.id">
        <RouterLink class="flex justify-between px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-sky-50" :to="{ name: 'ministry-schedule', params: { id: entry.id } }">
          {{ entry.name }} <span class="text-sky-700">{{ tr('Open roster ›') }}</span>
        </RouterLink>
      </li>
    </ul>
  </div>
  </div>
</template>
