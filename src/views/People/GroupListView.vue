<script setup lang="ts">
import { tr } from '@/i18n'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import { inject, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '@/components/Forms/Button.vue'
import Input from '@/components/Forms/Input.vue'
import Label from '@/components/Forms/Label.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import { hasPermission } from '@/accessSession'
import Paginator from '@/components/Paginator.vue'
import Toaster from '@/components/Widgets/Toaster.vue'

const axios = inject<AxiosInstance>('axios')
const router = useRouter()
const route = useRoute()

const groups = ref<Record<string, any>[]>([])
const isLoading = ref(true)
const loadFailed = ref(false)
let loadSequence = 0
const showError = ref(false)
const page = ref(1)
const perPage = ref(10)
const totalPages = ref(0)
const isOpen = ref(false)
const isCreating = ref(false)
const draft = reactive({
  name: '',
  description: '',
})

const loadGroups = (currentPage, itemsPerPage) => {
  const request = ++loadSequence
  isLoading.value = true
  loadFailed.value = false
  axios
    .get('/groups', { params: { page: currentPage, page_size: itemsPerPage, department_id: route.params.ministryId, status: route.params.ministryId ? 'active' : undefined } })
    .then((response) => {
      if (request !== loadSequence) return
      groups.value = response.data.items
      page.value = response.data.page
      totalPages.value = Math.ceil(response.data.total / response.data.size)
    })
    .catch(() => {
      if (request !== loadSequence) return
      loadFailed.value = true
    })
    .finally(() => {
      if (request === loadSequence) isLoading.value = false
    })
}

watch(() => route.params.ministryId, () => {
  groups.value = []
  page.value = 1
  loadGroups(1, perPage.value)
}, { immediate: true })

const createGroup = () => {
  if (isCreating.value || !draft.name.trim()) return
  isCreating.value = true
  axios
    .post('/groups', {
      name: draft.name,
      description: draft.description || null,
      status: 'active',
    })
    .then((response) => {
      router.push({ name: 'group', params: { id: response.data.id } })
    })
    .catch(() => {
      showError.value = true
      isCreating.value = false
    })
}

</script>

<template>
  <Toaster :message="tr('Couldn\'t load groups. Please try again.')" type="error" :show="showError" @close="showError = false"></Toaster>
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow min-w-0">{{ route.params.ministryId ? (groups[0]?.ministry?.name || tr('Ministry')) + tr(' groups') : tr('Groups') }}</h1>
      <Button v-if="!route.params.ministryId && hasPermission('groups.create')" @click="isOpen = true">{{ tr('Add group') }}</Button>
    </div>
    <LoadingIndicator v-if="isLoading" :label="tr('Loading groups…')" />
    <div v-else-if="loadFailed" class="app-page-section app-empty-state" role="alert">
      {{ tr('Couldn\'t retrieve groups.') }} <button type="button" class="app-link-btn" @click="loadGroups(page, perPage)">{{ tr('Try again') }}</button>
    </div>
    <div class="app-page-section" v-if="!isLoading && !loadFailed && groups.length === 0">
      <div class="app-empty-state">
        <div>
          <p class="font-medium text-gray-800">{{ tr('No groups yet') }}</p>
          <p v-if="!route.params.ministryId" class="mt-1 text-sm text-gray-500">{{ tr('A group created here is not in a ministry until you assign one.') }}</p>
        </div>
      </div>
    </div>
    <div class="app-page-section" v-if="!loadFailed && groups.length > 0">
      <div class="app-panel">
        <ul v-if="route.params.ministryId" class="divide-y divide-slate-100">
          <li v-for="group in groups" :key="group.id">
            <router-link :to="{name:'group',params:{id:group.id}}" class="flex items-center gap-3 p-4 no-underline hover:bg-slate-50">
              <span class="min-w-0 grow break-words">
                <strong class="text-slate-900">{{ group.name }}</strong>
                <span v-if="group.automatic" class="ml-2 rounded-full bg-sky-50 px-2 py-1 text-xs text-sky-800">{{ tr('Automatic') }}</span>
                <span v-if="group.category?.name" class="mt-1 block text-xs text-slate-500">{{ group.category.name }}</span>
                <span v-if="group.description" class="mt-1 block text-sm text-slate-600">{{ group.description }}</span>
              </span>
              <span class="text-xs capitalize text-slate-500">{{ group.status }}</span>
              <span aria-hidden="true">›</span>
            </router-link>
          </li>
        </ul>
        <div v-else class="app-table-wrap">
          <table class="app-data-table min-w-[40rem]">
            <thead>
              <tr>
                <th>{{ tr('Name') }}</th>
                <th>{{ tr('Ministry') }}</th>
                <th>{{ tr('Category') }}</th>
                <th>{{ tr('Status') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in groups" :key="group.id">
                <td>
                  <router-link class="font-medium no-underline" :to="{ name: 'group', params: { id: group.id } }">{{ group.name }}</router-link>
                  <span v-if="group.automatic" class="ml-2 inline-block rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-900">{{ tr('Automatic') }}</span>
                  <p v-if="group.description" class="mt-0.5 max-w-md truncate text-xs text-gray-400">{{ group.description }}</p>
                </td>
                <td class="text-gray-600">
                  <router-link v-if="group.ministry && hasPermission('departments.view')" class="no-underline" :to="{ name: 'ministry', params: { id: group.ministry.id } }">{{ group.ministry.name }}</router-link>
                  <span v-else>{{ group.ministry?.name }}</span>
                </td>
                <td class="text-gray-600">{{ group.category?.name }}</td>
                <td>
                  <span class="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium capitalize text-gray-700">{{ group.status }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Paginator :page="page" :total-pages="totalPages" :items-per-page="perPage" :load-page="loadGroups" />
      </div>
    </div>
  </div>
  <Dialog :show="isOpen" :title="tr('Add group')" :is-form="true" @close="isOpen = false" @submit="createGroup">
    <template #default>
      <div class="mb-4">
        <Label for-id="group_name">{{ tr('Name') }}</Label>
        <Input class="w-full" id="group_name" type="text" v-model="draft.name"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="group_description">{{ tr('Description') }}</Label>
        <Input class="w-full" id="group_description" type="text" v-model="draft.description"></Input>
      </div>
      <p class="text-sm text-gray-500">{{ tr('This group stays unassigned. Open a ministry to create a group that belongs to it, or assign this one later.') }}</p>
    </template>
    <template #controls>
      <div class="flex items-center">
        <div class="grow">
          <Button stealth @click="isOpen = false">{{ tr('Cancel') }}</Button>
        </div>
        <Button type="submit" :show-loader="isCreating">{{ tr('Create') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
