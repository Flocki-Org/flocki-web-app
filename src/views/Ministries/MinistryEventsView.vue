<script setup lang="ts">
import { tr } from '@/i18n'
import { inject, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import MinistryEventsPanel from './MinistryEventsPanel.vue'

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const router = useRouter()
const ministry = ref<Record<string, any> | null>(null)
const loading = ref(true)
const failed = ref(false)
const notice = ref('')
const actionError = ref('')

async function load() {
  loading.value = true
  failed.value = false
  try {
    const data = (await axios.get(`/departments/${route.params.ministryId}`)).data
    if (data?.eventsEnabled === false) {
      await router.replace({ name: 'ministry', params: { id: data.id } })
      return
    }
    ministry.value = data
  } catch {
    failed.value = true
    ministry.value = null
  } finally {
    loading.value = false
  }
}

watch(() => route.params.ministryId, () => { void load() }, { immediate: true })
</script>

<template>
  <Toaster :message="notice" type="success" :show="Boolean(notice)" @close="notice = ''" />
  <Toaster :message="actionError" type="error" :show="Boolean(actionError)" @close="actionError = ''" />
  <LoadingIndicator v-if="loading" :label="tr('Loading ministry events…')" />
  <div v-else class="app-page">
    <div class="app-page-header">
      <router-link class="inline-flex shrink-0 text-gray-600 no-underline hover:text-sky-600"
        :to="ministry ? { name: 'ministry', params: { id: ministry.id } } : { name: 'ministries' }"
        :aria-label="tr('Back to ministry')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z"></path></svg>
      </router-link>
      <h1 class="grow min-w-0 break-words">{{ ministry ? ministry.name + tr(' · Events') : tr('Events') }}</h1>
    </div>
    <p v-if="failed" class="text-sm text-red-700" role="alert">{{ tr('Couldn\'t load this ministry.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button></p>
    <MinistryEventsPanel v-else-if="ministry" :ministry-id="ministry.id" :ministry="ministry"
      @notice="notice = $event" @error="actionError = $event" />
  </div>
</template>
