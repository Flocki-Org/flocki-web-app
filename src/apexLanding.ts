import { createApp } from 'vue'
import '@/assets/base.css'
import ApexLanding from '@/views/ApexLanding.vue'

export function mountApexLanding() {
  document.title = 'Flocki'
  createApp(ApexLanding).mount('#app')
}
