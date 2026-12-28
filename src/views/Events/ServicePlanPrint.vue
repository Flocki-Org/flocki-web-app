<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed } from 'vue'
import dayjs from 'dayjs'
import type { Occurrence, PlanItem } from '@/api/events'
import { locationLine, planItemLabel, timeRange } from '@/utils/events'
import { scheduledMinutes, sectionStarts, timingLabel } from '@/utils/servicePlanLayout'
import { songNeedsTitle } from './planSongValidation'

const props = defineProps<{
  title: string
  occurrence?: Occurrence | null
  isTemplate?: boolean
  serviceLeader?: string | null
  serviceTheme?: string
  status: 'draft' | 'final'
  unsaved?: boolean
  items: PlanItem[]
  starts: string[]
}>()

const primarySermon = computed(() => {
  const sermons = props.items.filter(item => item.itemType === 'sermon')
  return sermons.find(item => clean(item.title) || clean(item.scriptureReference))
    ?? sermons.find(item => person(item))
})
const venue = computed(() => locationLine(props.occurrence?.location, props.occurrence?.venue))
const time = computed(() => props.occurrence ? timeRange(props.occurrence) : '')
const duration = computed(() => props.items.reduce((total, item) => total + scheduledMinutes(item), 0))
const scheduled = computed(() => Boolean(props.starts[0]))
const statusText = computed(() => {
  if (props.isTemplate) return 'Service template'
  if (props.occurrence?.status === 'cancelled') return 'Cancelled service'
  if (props.unsaved) return 'Working copy · unsaved changes'
  return props.status === 'final' ? 'Final service plan' : 'Draft service plan'
})

function clean(value?: string | null) {
  return value?.trim() ?? ''
}
function person(item: PlanItem) {
  return clean(item.personDisplayName) || clean(item.personName)
}
function itemTitle(item: PlanItem) {
  return clean(item.songName) || clean(item.title) || (songNeedsTitle(item) ? tr('Song to be chosen') : planItemLabel(item.itemType))
}
</script>

<template>
  <article class="service-print" :aria-label="tr('Printed service plan')">
    <header class="run-header">
      <p class="run-kicker">{{ tr(statusText) }}</p>
      <h1>{{ title }}</h1>
      <p v-if="occurrence" class="run-date">
        {{ dayjs(occurrence.date).locale(language).format('dddd D MMMM YYYY') }}<template v-if="time"> · {{ time }}</template>
      </p>
      <p v-if="occurrence?.status === 'cancelled' && clean(occurrence.cancelReason)" class="run-meta">{{ occurrence.cancelReason }}</p>
      <dl v-if="venue || serviceLeader || clean(serviceTheme) || items.length" class="run-facts">
        <div v-if="serviceLeader && !isTemplate"><dt>{{ tr('Service leader') }}</dt><dd>{{ serviceLeader }}</dd></div>
        <div v-if="venue"><dt>{{ tr('Venue') }}</dt><dd>{{ venue }}</dd></div>
        <div v-if="clean(serviceTheme) && !isTemplate"><dt>{{ tr('Service theme') }}</dt><dd>{{ serviceTheme }}</dd></div>
        <div v-if="items.length"><dt>{{ tr('Planned duration') }}</dt><dd>{{ duration }} {{ tr('min') }}</dd></div>
      </dl>
    </header>

    <section v-if="primarySermon && !isTemplate" class="sermon-summary" :aria-label="tr('Sermon')">
      <p class="run-kicker">{{ tr('Sermon') }}</p>
      <h2 v-if="clean(primarySermon.title)">{{ primarySermon.title }}</h2>
      <p v-if="clean(primarySermon.scriptureReference)" class="sermon-passage"><span class="sr-only">{{ tr('Passage:') }} </span>{{ primarySermon.scriptureReference }}</p>
      <p v-if="person(primarySermon)" class="run-meta"><strong>{{ tr('Preacher:') }}</strong> {{ person(primarySermon) }}</p>
    </section>

    <table v-if="items.length" class="run-order">
      <caption>{{ tr('Running order') }}</caption>
      <colgroup><col class="run-start"><col><col class="run-person"><col class="run-duration"></colgroup>
      <thead><tr>
        <th scope="col">{{ scheduled ? tr('Start') : '#' }}</th>
        <th scope="col">{{ tr('Item') }}</th>
        <th scope="col">{{ tr('Assigned to') }}</th>
        <th scope="col" class="number">{{ tr('Time') }}</th>
      </tr></thead>
      <tbody>
        <template v-for="(item, index) in items" :key="index">
        <tr v-if="sectionStarts(items, index)" class="run-section"><th colspan="4"><span class="run-section-band">{{ item.sectionTitle }}</span></th></tr>
        <tr>
          <td>
            <svg v-if="item.duringItemKey" class="during-cue" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 5v10h13m-4-4 4 4-4 4" />
            </svg>
            <template v-else>{{ (scheduled ? starts[index] : String(index + 1)) || '—' }}</template>
          </td>
          <td>
            <p class="item-title">{{ itemTitle(item) }}</p>
            <p v-if="item.duringItemKey" class="run-meta">{{ timingLabel(items, item) }}</p>
            <p class="run-meta">
              <template v-if="itemTitle(item) !== planItemLabel(item.itemType)">{{ planItemLabel(item.itemType) }}</template>
              <template v-if="item.itemType === 'song' && clean(item.songKey || item.songDefaultKey)">
                {{ itemTitle(item) !== planItemLabel(item.itemType) ? ' · ' : '' }}{{ tr('Key') }} {{ item.songKey || item.songDefaultKey }}
              </template>
              <template v-if="clean(item.scriptureReference)">
                {{ itemTitle(item) !== planItemLabel(item.itemType) ? ' · ' : '' }}{{ item.scriptureReference }}
              </template>
            </p>
            <p v-if="clean(item.leaderCue)" class="item-notes"><strong>{{ tr('Leader cue:') }}</strong> {{ item.leaderCue }}</p>
            <p v-if="clean(item.notes)" class="item-notes">{{ item.notes }}</p>
          </td>
          <td>{{ [clean(item.assignedGroupName), person(item)].filter(Boolean).join(' · ') || '—' }}</td>
          <td class="number">{{ item.duringItemKey || item.durationMinutes == null ? '—' : item.durationMinutes + tr(' min') }}</td>
        </tr>
        </template>
      </tbody>
    </table>
    <p v-else class="empty-order">{{ tr('No items have been added to the running order.') }}</p>
  </article>
</template>

<style scoped>
.service-print { display: none; }
@media print {
  @page { margin: 13mm 14mm 14mm; }
  .service-print { display: block; color: #111827; font-size: 10.5pt; line-height: 1.37; overflow-wrap: anywhere; }
  .run-section { break-after: avoid; }
  .run-header { padding-bottom: 3mm; }
  .run-header h1 { margin: 1mm 0; font-size: 23pt; line-height: 1.13; }
  .run-kicker { font-size: 8.5pt; font-weight: 750; text-transform: uppercase; letter-spacing: .075em; }
  .run-date { font-size: 11pt; }
  .run-meta { color: #3d4656; font-size: 9pt; }
  .run-meta:empty { display: none; }
  .run-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 1mm 6mm; margin-top: 3mm; font-size: 9.5pt; }
  .run-facts > div { min-width: 0; }
  .run-facts dt, .run-facts dd { display: inline; }
  .run-facts dt { font-weight: 700; }
  .run-facts dt::after { content: ': '; white-space: pre; }
  .sermon-summary { border: 1px solid #cbd5e1; border-left: 2.5pt solid #445973; padding: 3mm 3.6mm; margin-bottom: 5mm; break-inside: avoid; }
  .sermon-summary h2 { margin: .5mm 0; font-size: 15pt; line-height: 1.22; }
  .sermon-summary .sermon-passage { font-weight: 650; margin-top: .5mm; }
  .sermon-summary .run-meta { margin-top: .5mm; }
  .run-order { width: 100%; table-layout: fixed; border-collapse: collapse; }
  .run-order caption { text-align: left; font-size: 13pt; font-weight: 750; margin: 1mm 0 2mm; break-after: avoid; }
  .run-order thead { display: table-header-group; }
  .run-order tr { break-inside: avoid; }
  .run-order th { text-align: left; font-size: 8.5pt; border-block: 1px solid #9ca3af; }
  .run-order td { vertical-align: top; border-bottom: 1px solid #d1d5db; }
  .run-order td, .run-order th { padding: 1.55mm 1.6mm; }
  .run-order .run-section th { border: 0; padding: 2.2mm 0 .8mm; break-after: avoid; }
  .run-section-band {
    display: block; background-color: #eef2f6; border-left: 2.5pt solid #445973;
    padding: 1.6mm 2.6mm; font-size: 10pt; font-weight: 750; line-height: 1.25;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .run-start { width: 13%; }
  .run-person { width: 20%; }
  .run-duration { width: 12%; }
  .run-order .number { text-align: right; white-space: nowrap; }
  .during-cue { display: inline-block; width: 10pt; height: 10pt; vertical-align: middle; }
  .item-title { font-weight: 700; }
  .item-notes { font-size: 9pt; margin-top: .7mm; white-space: pre-wrap; }
  .empty-order { margin-top: 3mm; }
}
</style>
