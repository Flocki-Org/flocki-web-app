<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, onMounted } from 'vue'
import { eventsApi, namedTemplatesApi, type CoverageView, type Occurrence, type PlanItem } from '@/api/events'

const props = defineProps<{ service?: Occurrence; templateId?: number }>()
const items = ref<PlanItem[]>([])
const roster = ref<CoverageView[]>([])
const pending = ref(true)
const failed = ref(false)
async function load() {
  pending.value = true
  failed.value = false
  try {
    if (props.service) {
      const plan = await eventsApi.plan(props.service.seriesId, props.service.originalDate)
      roster.value = (plan.rosterCoverage ?? []).filter(row => row.state !== 'not_required')
    } else if (props.templateId != null) {
      items.value = (await namedTemplatesApi.get(props.templateId)).items
    }
  } catch {
    failed.value = true
  } finally {
    pending.value = false
  }
}
onMounted(load)
</script>
<template>
  <div class="border-t border-slate-100 bg-slate-50 px-5 py-4 text-sm">
    <p v-if="pending" role="status">{{ tr('Loading details…') }}</p>
    <p v-else-if="failed" role="alert">{{ tr('Couldn’t load details.') }} <button class="app-link-btn" @click="load">{{ tr('Retry') }}</button></p>
    <template v-else-if="service">
      <p v-if="!roster.length">{{ tr('No ministry coverage details available.') }}</p>
      <ul class="flex flex-wrap gap-3">
        <li v-for="row in roster" :key="row.ministryId" class="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <strong>{{ row.name }}</strong>
          <span v-if="row.state === 'cover' || row.duties.some(d => d.needsCover)" class="ml-2 text-amber-800">{{ tr('Needs cover') }}</span>
          <span v-else-if="row.state === 'unassigned'" class="ml-2 text-amber-800">{{ tr('Unassigned') }}</span>
          <span v-else class="ml-2 text-teal-800">{{ tr('Rostered') }}</span>
          <p v-for="(d,i) in row.duties" :key="i" class="mt-1 text-xs text-slate-600">{{ d.label }} · {{ d.names.join(', ') || tr('Unassigned') }}</p>
        </li>
      </ul>
    </template>
    <template v-else>
      <p v-if="!items.length">{{ tr('No items in this template yet.') }}</p>
      <ol class="max-w-2xl space-y-2">
        <li v-for="(item,i) in items" :key="i" class="flex gap-3">
          <span class="w-5 shrink-0 text-right text-slate-500">{{ i+1 }}</span>
          <span class="grow">{{ item.title || item.songName || item.scriptureReference || item.itemType.replaceAll('_', ' ') }}</span>
          <span v-if="item.durationMinutes" class="whitespace-nowrap text-slate-500">{{ item.durationMinutes }} {{ tr('min') }}</span>
        </li>
      </ol>
    </template>
  </div>
</template>
