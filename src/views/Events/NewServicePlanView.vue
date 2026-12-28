<script setup lang="ts">
import { tr } from '@/i18n'
import dayjs from 'dayjs'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { emptyDraft, eventsApi } from '@/api/events'
import EventForm from '@/components/events/EventForm.vue'
import Button from '@/components/Forms/Button.vue'
import { isoDate } from '@/utils/events'

const router = useRouter()
const draft = ref(emptyDraft(isoDate(dayjs())))
const saving = ref(false)
const error = ref('')

async function create() {
  if (saving.value) return
  if (!draft.value.title?.trim() || !draft.value.startDate || !draft.value.eventTypeId) {
    error.value = tr('Enter a title and date, and choose a service type.')
    return
  }
  saving.value = true
  error.value = ''
  try {
    const service = await eventsApi.create(draft.value)
    await router.push({ name: 'service-plan', params: { seriesId: service.id, date: service.startDate } })
  } catch (err: unknown) {
    const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
    error.value = typeof detail === 'string' ? detail : tr('Couldn\'t create the service.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <router-link class="app-link-btn" :to="{ name: 'services' }">{{ tr('Back to services') }}</router-link>
      <h1>{{ tr('Create service plan') }}</h1>
    </div>
    <form class="app-page-section mx-auto max-w-4xl" @submit.prevent="create">
      <p class="mb-4 text-sm text-slate-600">{{ tr('Set the service date and time. Then you can add items or start from one of your templates.') }}</p>
      <p v-if="error" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ error }}</p>
      <fieldset :disabled="saving" class="min-w-0">
        <legend class="sr-only">{{ tr('Service details') }}</legend>
        <EventForm v-model="draft" mode="create" service-only />
        <div class="mt-5 flex justify-end gap-2">
          <router-link class="app-link-btn" :to="{ name: 'services' }">{{ tr('Cancel') }}</router-link>
          <Button type="submit" :disabled="!draft.eventTypeId" :show-loader="saving">{{ tr('Create and open plan') }}</Button>
        </div>
      </fieldset>
    </form>
  </div>
</template>
