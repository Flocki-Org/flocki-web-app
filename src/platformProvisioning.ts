import { monitorVueApp } from '@/monitoring'
import { createApp } from 'vue'
import '@/assets/base.css'
import PlatformProvisioning from '@/views/PlatformProvisioning.vue'

export function mountPlatformProvisioning() {
  document.title = 'Tenant provisioning | Flocki'
  monitorVueApp(createApp(PlatformProvisioning)).mount('#app')
}
