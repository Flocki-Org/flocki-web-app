<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, ref } from 'vue'
import { axios } from '@/axios'
import { accessError } from '@/api/access'
type Review = { groupId: number; group: string; personId: number; person: string; title: string; administrator: boolean }
const items = ref<Review[]>([])
const error = ref('')
const saving = ref(false)
async function load() {
  try { items.value = (await axios.get<Review[]>('/access/group-review')).data }
  catch { error.value = tr('Could not load earlier assignments.') }
}
onMounted(load)
async function resolve(row: Review) {
  if (saving.value || !confirm(tr('Remove ') + row.title + ' for ' + row.person + ' in ' + row.group + '? Any existing membership stays in place.')) return
  saving.value = true
  error.value = ''
  try {
    if (row.administrator) await axios.delete('/groups/' + row.groupId + '/administrators/' + row.personId)
    else await axios.put('/groups/' + row.groupId + '/members/' + row.personId, { roleName: 'Member' })
    await load()
  } catch (e) { error.value = accessError(e, 'Could not update this assignment.') }
  finally { saving.value = false }
}
</script>
<template>
  <p v-if="error" class="text-sm text-red-800" role="alert">{{ error }}</p>
  <details v-if="items.length" class="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
    <summary class="cursor-pointer font-semibold">{{ tr('Review earlier assignments (') }}{{ items.length }})</summary>
    <p class="mt-2">{{ tr('These appointments are unchanged. Confirm any new responsibilities in Leadership before clearing an earlier appointment.') }}</p>
    <p v-for="item in items" :key="[item.groupId,item.personId,item.title].join('-')" class="mt-3 flex flex-wrap gap-3">
      <span class="grow">{{ item.person }} · {{ item.group }} · {{ item.title }}</span>
      <button class="underline" :disabled="saving" @click="resolve(item)">{{ tr('Remove') }} {{ item.administrator ? 'access' : 'title' }}</button>
    </p>
  </details>
</template>
