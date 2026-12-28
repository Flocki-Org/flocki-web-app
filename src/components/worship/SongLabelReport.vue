<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import { classificationFields, labelIdentity, type SongClassification } from '@/views/Worship/songClassification'

const props = defineProps<{ classification: Partial<SongClassification> }>()
const groups = computed(() => {
  const reasons = new Map((props.classification.labelReasons ?? []).map(entry =>
    [labelIdentity(entry.kind, entry.label), entry]))
  return classificationFields.map(field => ({
    ...field,
    rows: (props.classification[field.key] ?? []).map(label => ({
      label, entry: reasons.get(labelIdentity(field.kind, label)),
    })),
  })).filter(group => group.rows.length)
})
</script>

<template>
  <p v-if="!groups.length" class="text-sm text-slate-500">{{ tr('No labels yet.') }}</p>
  <div v-else class="space-y-4">
    <section v-for="group in groups" :key="group.key" class="min-w-0">
      <h3 class="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{{ group.label }}</h3>
      <dl class="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        <div v-for="{ label, entry } in group.rows" :key="label" class="space-y-1 break-words px-3 py-2.5">
          <dt class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">
            {{ label }}
            <span v-if="entry?.connection" class="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">
              {{ entry.connection === 'direct_quote' ? tr('Direct quote') : tr('Clear allusion') }}
            </span>
            <span v-if="entry?.needsReview" class="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-900">{{ tr('Needs review') }}</span>
          </dt>
          <dd class="text-sm text-slate-700 whitespace-pre-line">{{ entry?.reason || tr('No reason added yet.') }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>
