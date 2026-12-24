import { createApp } from 'vue'
import '@/assets/base.css'
import PlatformProvisioning from '@/views/PlatformProvisioning.vue'

export function mountPlatformProvisioning() {
  document.title = 'Tenant provisioning | Flocki'
  createApp(PlatformProvisioning).mount('#app')
}
