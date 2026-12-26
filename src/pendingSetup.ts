import { monitorVueApp } from '@/monitoring'
import { createApp } from 'vue'
import '@/assets/base.css'
import SetupChurchWizard from '@/views/SetupChurchWizard.vue'
import type { TenantBootstrap } from '@/tenantBootstrap'

export function mountPendingSetup(tenant: TenantBootstrap) {
  document.title = `Set up ${tenant.name || tenant.slug}`
  monitorVueApp(createApp(SetupChurchWizard, { tenant })).mount('#app')
}
