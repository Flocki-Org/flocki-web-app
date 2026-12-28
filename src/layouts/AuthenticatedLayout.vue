<script setup lang="ts">
import { tr } from '@/i18n'
import { accessIdentity, canOpenRoute, refreshAccessIdentity } from '@/accessSession'
import { onMounted, onUnmounted, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import MainSidebar from '@/views/Layout/MainSidebar.vue'
import MainTopbar from '@/views/Layout/MainTopbar.vue'
import { provideSidebar } from '@/composables/useSidebar'
import { provideNavigationMenu } from '@/composables/useNavigationMenu'

import { currentTenant } from '@/tenantBootstrap'

const isDemo = currentTenant()?.is_demo === true
const route = useRoute()
const sidebar = provideSidebar()
const navigation = provideNavigationMenu()
function refreshAccess() {
  void refreshAccessIdentity(true).then(() => navigation.refreshPins()).catch(() => {})
}

const closeOnDesktop = () => {
  if (window.matchMedia('(min-width: 1024px)').matches) {
    sidebar.close()
  }
}

watch(
  () => route.fullPath,
  () => {
    sidebar.close()
  },
)

onMounted(() => {
  window.addEventListener('resize', closeOnDesktop)
  window.addEventListener('focus', refreshAccess)
})

onUnmounted(() => {
  window.removeEventListener('resize', closeOnDesktop)
  window.removeEventListener('focus', refreshAccess)
})
</script>

<template>
  <div class="min-h-full">
    <div class="print-hidden">
      <MainSidebar />
      <MainTopbar />
      <div v-if="isDemo" role="status" class="border-y border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900 lg:ml-menu"><strong>{{ tr('Demo workspace') }}</strong> {{ tr('· Fictional sample data. Do not enter real church records.') }}</div>
    </div>
    <RouterView :key="['group', 'ministry'].includes(String(route.name)) ? route.path : undefined" v-if="accessIdentity && canOpenRoute(route.name)" />
    <section v-else-if="accessIdentity" class="app-page p-6">
      <h1>{{ tr('Access not available') }}</h1>
      <p class="mt-2 text-sm text-slate-600">{{ tr('Your current roles don’t give you access to this section.') }}</p>
      <RouterLink to="/" class="app-link-btn mt-4">{{ tr('Back to dashboard') }}</RouterLink>
    </section>
  </div>
</template>
