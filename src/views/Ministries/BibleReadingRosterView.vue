<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, ref } from 'vue'
import { hasPermission } from '@/accessSession'
import { rostersApi, type RosterOption } from '@/api/rosters'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import MinistryScheduleView from './MinistryScheduleView.vue'

const ministries = ref<RosterOption[]>([])
const chosen = ref<number | null>(null)
const loading = ref(true)
const failed = ref(false)
async function load() {
  loading.value = true
  failed.value = false
  try {
    ministries.value = (await rostersApi.list()).filter(ministry => ministry.ministryType === 'corporate-bible-reading')
    chosen.value = ministries.value[0]?.id ?? null
  } catch { failed.value = true }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <LoadingIndicator v-if="loading" :label="tr('Loading Bible Reading…')" />
  <template v-else-if="chosen !== null">
    <div v-if="ministries.length > 1" class="app-page !pb-0">
      <label class="mx-auto block max-w-5xl px-4 pt-4 text-sm font-medium text-slate-700 sm:px-6">
        {{ tr('Bible reading ministry') }}
        <select v-model.number="chosen" class="app-field mt-1 max-w-xs">
          <option v-for="ministry in ministries" :key="ministry.id" :value="ministry.id">{{ ministry.name }}</option>
        </select>
      </label>
    </div>
    <MinistryScheduleView :key="chosen" :ministry-id="chosen" bible-reading />
  </template>
  <div v-else class="app-page">
    <section class="mx-auto max-w-5xl space-y-3 px-4 py-6 sm:px-6">
      <h1 class="text-3xl font-semibold text-slate-900">{{ tr('Bible Reading') }}</h1>
      <p v-if="failed" class="rounded-lg bg-red-50 p-4 text-sm text-red-800" role="alert">
        {{ tr('Could not load the Bible reading roster.') }} <button type="button" class="underline" @click="load">{{ tr('Try again') }}</button>
      </p>
      <div v-else class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
        <p>{{ tr('No Bible Readers ministry is available to you yet.') }}</p>
        <p v-if="hasPermission('departments.create')" class="mt-2">{{ tr('In Ministries, choose the Corporate Bible Reading type and enable its roster.') }}</p>
        <RouterLink v-if="hasPermission('departments.view')" class="app-link-btn mt-3" :to="{ name: 'ministries' }">{{ tr('Open Ministries') }}</RouterLink>
      </div>
    </section>
  </div>
</template>
