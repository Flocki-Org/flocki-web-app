<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import { rostersApi } from '@/api/rosters'
const router = useRouter()
onMounted(async () => {
  try {
    if (hasPermission('departments.view')) {
      const { data } = await axios.get<{ ministryType: string; id: number }[]>('/departments')
      const match = data.find(m => m.ministryType === 'service-leading')
      return router.replace(match ? { name: 'ministry', params: { id: match.id } } : { name: 'ministries' })
    }
    const roster = (await rostersApi.list()).find(m => m.ministryType === 'service-leading')
    if (roster) return router.replace({ name: 'ministry-schedule', params: { id: roster.id } })
  } catch { /* The old bookmark may no longer be accessible. */ }
  return router.replace({ name: hasPermission('services.view') ? 'services' : 'my-assignments' })
})
</script>
<template><p class="p-5 text-sm" role="status">{{ tr('Opening Service Leaders…') }}</p></template>
