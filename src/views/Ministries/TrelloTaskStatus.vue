<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import { trelloStatusLabel, trelloTaskLink, type TrelloTaskLink } from '@/trelloTaskStatus'

const props = withDefaults(defineProps<{ trello?: TrelloTaskLink | null; showLink?: boolean }>(), { showLink: true })
const link = computed(() => trelloTaskLink(props.trello))
</script>

<template>
  <span v-if="link" class="trello-status" :data-status="link.status">
    <span class="trello-status-label">{{ trelloStatusLabel(link.status) }}</span>
    <a
      v-if="showLink && link.url"
      class="trello-open"
      :href="link.url"
      target="_blank"
      rel="noopener noreferrer"
      @click.stop
    >{{ tr('Open in Trello') }}</a>
  </span>
</template>

<style scoped>
.trello-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  max-width: 100%;
  font-size: 12px;
  line-height: 1.35;
  font-weight: 550;
}
.trello-status-label {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
}
.trello-status[data-status='synced'] .trello-status-label {
  color: #3d5a73;
  background: #eef3f7;
  border-color: #d5e0ea;
}
.trello-status[data-status='pending'] .trello-status-label {
  color: #075985;
  background: #e0f2fe;
  border-color: #bae6fd;
}
.trello-status[data-status='conflict'] .trello-status-label {
  color: #92400e;
  background: #fffbeb;
  border-color: #fde68a;
}
.trello-status[data-status='failed'] .trello-status-label {
  color: #9f1239;
  background: #fff1f2;
  border-color: #fecdd3;
}
.trello-status[data-status='outside_scope'] .trello-status-label {
  color: #5b21b6;
  background: #f5f3ff;
  border-color: #ddd6fe;
}
.trello-open {
  color: #076b98;
  font-weight: 650;
  text-decoration: none;
}
.trello-open:hover { text-decoration: underline; }
</style>
