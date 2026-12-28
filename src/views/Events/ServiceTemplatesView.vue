<script setup lang="ts">
import { tr } from '@/i18n'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import './serviceDirectory.css'
import ServicePreview from './ServicePreview.vue'
import { hasPermission, canOpenRoute } from '@/accessSession'
import { computed, ref } from 'vue'
import { namedTemplatesApi, type NamedTemplateSummary } from '@/api/events'

const templates = ref<NamedTemplateSummary[]>([])
const query = ref('')
const expanded = ref<number | null>(null)
const visible = computed(() => templates.value.filter(t => t.name.toLowerCase().includes(query.value.trim().toLowerCase())))
const pending = ref(true)
const error = ref('')
const removing = ref(false)

async function load() {
  pending.value = true
  error.value = ''
  try {
    templates.value = await namedTemplatesApi.list()
  } catch {
    error.value = tr('Couldn\'t load templates.')
  } finally {
    pending.value = false
  }
}

async function remove(template: NamedTemplateSummary) {
  if (removing.value || !window.confirm(tr('Delete \x22') + template.name + '"? Saved plans will not change.')) return
  removing.value = true
  error.value = ''
  try {
    await namedTemplatesApi.remove(template.id)
    templates.value = templates.value.filter(item => item.id !== template.id)
  } catch {
    error.value = tr('Couldn\'t delete this template.')
  } finally {
    removing.value = false
  }
}

void load()
</script>

<template>
  <main class="app-page service-directory">
    <header class="app-page-header template-header">
      <router-link v-if="canOpenRoute('services')" class="app-action-secondary" :aria-label="tr('Back to services')" :to="{name:'services'}">←</router-link>
      <h1 class="grow">{{ tr('Service templates') }}</h1>
      <router-link v-if="hasPermission('service_templates.create')" class="app-action-primary" :to="{name:'new-service-template'}">{{ tr('+ Create template') }}</router-link>
    </header>
    <div class="app-page-section">
      <div class="app-panel">
        <div class="directory-tools">
          <p class="grow text-sm text-slate-600">{{ tr('Changes apply to future plans. Existing services stay unchanged.') }}</p>
          <input type="search" class="app-field max-w-sm" v-model="query" :aria-label="tr('Search templates')" :placeholder="tr('Search templates')" />
        </div>
        <p v-if="error" class="p-4 text-sm text-red-700" role="alert">{{ error }} <button class="app-link-btn" @click="load">{{ tr('Reload list') }}</button></p>
        <LoadingIndicator v-if="pending" :label="tr('Loading templates…')" />
        <p v-else-if="!error && !templates.length" class="app-empty-state">{{ tr('No service templates yet.') }}</p>
        <p v-else-if="templates.length && !visible.length" class="app-empty-state">{{ tr('No matching templates.') }} <button class="app-link-btn" @click="query=''">{{ tr('Clear search') }}</button></p>
        <ul v-else>
          <li v-for="t in visible" :key="t.id">
            <div class="template-row">
              <div class="date-tile">
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>
              </div>
              <div>
                <router-link class="directory-name" :to="{name:'named-service-template',params:{templateId:t.id}}">{{ t.name }}</router-link>
                <p class="directory-meta">{{ t.itemCount }} {{ t.itemCount===1?'item':'items' }}</p>
              </div>
              <div class="row-actions">
                <button class="directory-toggle" :aria-expanded="expanded===t.id" @click="expanded=expanded===t.id?null:t.id">{{ tr('Preview') }}</button>
                <router-link class="app-action-secondary" :to="{name:'named-service-template',params:{templateId:t.id}}">{{ hasPermission('service_templates.edit')?tr('Edit'):tr('Open') }}</router-link>
                <button v-if="hasPermission('service_templates.delete')" class="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700" :aria-label="tr('Delete ')+t.name" :title="tr('Delete template')" :disabled="removing" @click="remove(t)">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></svg>
                </button>
              </div>
            </div>
            <ServicePreview v-if="expanded===t.id" :template-id="t.id" />
          </li>
        </ul>
      </div>
    </div>
  </main>
</template>
