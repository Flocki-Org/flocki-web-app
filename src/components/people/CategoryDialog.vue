<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, onMounted, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import Dialog from '@/components/Widgets/Dialog.vue'
import Button from '@/components/Forms/Button.vue'
import { hasPermission } from '@/accessSession'

type Category = { id: number; name: string }
const props = defineProps<{ ids: number[] }>()
const emit = defineEmits<{ close: []; saved: [message: string]; partial: [ids: number[]] }>()
const api = inject<AxiosInstance>('axios')!
const assigning = computed(() => props.ids.length > 0)
const canCreate = computed(() => hasPermission('people.create'))
const categories = ref<Category[]>([])
const categoryId = ref<number | ''>('')
const name = ref('')
const creating = ref(false)
const loading = ref(false)
const failed = ref(false)
const busy = ref(false)
const error = ref('')
const retrying = ref(false)
const cleanName = computed(() => name.value.trim())
const duplicate = computed(() => categories.value.some(c => c.name.trim().toLowerCase() === cleanName.value.toLowerCase()))
const ready = computed(() => !loading.value && !failed.value && !busy.value &&
  (!assigning.value || hasPermission('people.edit')) &&
  (creating.value ? canCreate.value && cleanName.value && !duplicate.value : assigning.value && categoryId.value))

async function load() {
  loading.value = true
  failed.value = false
  try {
    const { data } = await api.get<Category[]>('/people/categories')
    categories.value = data
    creating.value = canCreate.value && (!assigning.value || !data.length)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function assign(id: number, category: number) {
  const { data } = await api.get<{categories: Category[]}>('/people/' + id)
  const ids = data.categories.map(c => c.id)
  if (!ids.includes(category)) {
    await api.patch('/people/' + id, { id, categoryIds: [...ids, category] })
  }
}

async function save() {
  if (!ready.value) return
  busy.value = true
  error.value = ''
  try {
    if (creating.value) {
      const { data } = await api.post<Category>('/people/categories', { name: cleanName.value })
      if (!assigning.value) {
        emit('saved', 'Created “' + data.name + '”.')
        return
      }
      categories.value.push(data)
      categoryId.value = data.id
      creating.value = false
    }
    const category = Number(categoryId.value)
    const ids = [...props.ids]
    const remaining: number[] = []
    for (let i = 0; i < ids.length; i += 5) {
      const batch = ids.slice(i, i + 5)
      const results = await Promise.allSettled(batch.map(id => assign(id, category)))
      results.forEach((r, index) => { if (r.status === 'rejected') remaining.push(batch[index]) })
    }
    if (remaining.length) {
      retrying.value = true
      emit('partial', remaining)
      error.value = tr('Could not update ') + remaining.length + (remaining.length === 1 ? ' profile.' : ' profiles.') + ' Retry to update only the remaining people.'
      return
    }
    const label = categories.value.find(c => c.id === category)?.name
    emit('saved', 'Assigned “' + label + '” to ' + ids.length + (ids.length === 1 ? ' person.' : ' people.'))
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    error.value = status === 409 ? tr('That category already exists. Check for an inactive category or choose another name.')
      : status === 403 ? tr('You do not have permission to create categories.') : tr('Could not create this category. Please try again.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog :show="true" :title="assigning ? tr('Assign category') : tr('People categories')" is-form @close="!busy && emit('close')" @submit="save">
    <div class="space-y-4 text-sm text-slate-600">
      <p v-if="assigning">{{ ids.length }} {{ ids.length === 1 ? 'person' : 'people' }} {{ tr('selected. Existing categories will be kept.') }}</p>
      <p v-else>{{ tr('Select people in the directory to assign a category. Each person can have more than one.') }}</p>
      <p v-if="loading" role="status">{{ tr('Loading categories…') }}</p>
      <p v-else-if="failed" role="alert">{{ tr('Could not load categories.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Retry') }}</button></p>
      <template v-else>
        <p v-if="!categories.length" class="rounded-lg bg-slate-50 p-3">
          {{ tr('No categories yet.') }} {{ canCreate ? tr('Create your first category below.') : tr('Ask someone with permission to create a category first.') }}
        </p>
        <ul v-else-if="!assigning" class="flex max-h-48 flex-wrap gap-2 overflow-auto" :aria-label="tr('Active categories')">
          <li v-for="c in categories" :key="c.id" class="rounded-md bg-sky-50 px-2 py-1 text-sky-800 wrap-anywhere">{{ c.name }}</li>
        </ul>
        <label v-else-if="!creating" class="block">
          <span class="app-label">{{ tr('Category') }}</span>
          <select v-model="categoryId" required :disabled="busy || retrying" class="app-field w-full">
            <option value="" disabled>{{ tr('Choose a category') }}</option>
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label v-if="creating" class="block">
          <span class="app-label">{{ tr('New category name') }}</span>
          <input v-model="name" class="app-field w-full" :placeholder="tr('e.g. Newcomers')" required :disabled="busy" />
          <span v-if="duplicate" role="alert" class="block mt-2 text-rose-700">{{ tr('This category already exists.') }}</span>
        </label>
        <button v-if="assigning && canCreate && categories.length && !retrying" type="button" class="app-link-btn"
          :disabled="busy" @click="creating = !creating; error = ''">{{ creating ? tr('Choose an existing category') : tr('+ Create a category') }}</button>
        <p v-if="error" role="alert" class="text-rose-700">{{ error }}</p>
      </template>
    </div>
    <template #controls>
      <div class="flex flex-wrap justify-end items-center gap-3">
        <Button stealth :disabled="busy" @click="emit('close')">{{ assigning || canCreate ? tr('Cancel') : tr('Close') }}</Button>
        <Button v-if="!failed && !loading && (creating || (assigning && categories.length))" type="submit" :show-loader="busy" :disabled="!ready">
          {{ retrying ? tr('Retry') : creating ? (assigning ? tr('Create and assign') : tr('Create category')) : tr('Assign category') }}
        </Button>
      </div>
    </template>
  </Dialog>
</template>
