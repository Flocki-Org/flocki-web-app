<script setup lang="ts">
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { ref } from 'vue'
import { namedTemplatesApi, type NamedTemplateSummary } from '@/api/events'

const templates = ref<NamedTemplateSummary[]>([])
const pending = ref(true)
const error = ref('')
const removing = ref(false)

async function load() {
  pending.value = true
  error.value = ''
  try {
    templates.value = await namedTemplatesApi.list()
  } catch {
    error.value = "Couldn't load templates."
  } finally {
    pending.value = false
  }
}

async function remove(template: NamedTemplateSummary) {
  if (removing.value || !window.confirm('Delete "' + template.name + '"? Saved plans will not change.')) return
  removing.value = true
  error.value = ''
  try {
    await namedTemplatesApi.remove(template.id)
    templates.value = templates.value.filter(item => item.id !== template.id)
  } catch {
    error.value = "Couldn't delete this template."
  } finally {
    removing.value = false
  }
}

void load()
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <router-link class="app-link-btn" :to="{ name: 'services' }">Back to services</router-link>
      <h1 class="grow">Service templates</h1>
      <router-link class="app-link-btn" :to="{ name: 'new-service-template' }">Create template</router-link>
    </div>
    <div class="app-page-section mx-auto max-w-5xl space-y-4">
      <p class="text-sm text-slate-600">Edit a saved template for future services. Plans that already used it won’t change.</p>
      <div v-if="error" class="app-panel app-panel-pad p-4 text-sm text-red-700" role="alert">
        {{ error }}
        <button type="button" class="app-link-btn ml-2" @click="load">Try again</button>
      </div>
      <LoadingIndicator v-if="pending" label="Loading templates…" />
      <p v-else-if="!error && templates.length === 0" class="app-empty-state">No templates available.</p>
      <ul v-if="!pending && templates.length" class="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        <li v-for="template in templates" :key="template.id" class="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <router-link class="font-semibold text-slate-800 underline-offset-4 hover:underline" :to="{ name: 'named-service-template', params: { templateId: template.id } }">{{ template.name }}</router-link>
            <p class="text-sm text-slate-500">{{ template.itemCount }} {{ template.itemCount === 1 ? 'item' : 'items' }}</p>
          </div>
          <div class="flex gap-2">
            <router-link class="app-link-btn" :to="{ name: 'named-service-template', params: { templateId: template.id } }">Edit</router-link>
            <button type="button" class="app-danger-btn" :disabled="removing" @click="remove(template)">Delete</button>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
