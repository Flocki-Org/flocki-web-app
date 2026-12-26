import { monitorVueApp } from '@/monitoring'
import { createApp } from 'vue'
import '@/assets/base.css'
import ApexLanding from '@/views/ApexLanding.vue'

export function mountApexLanding() {
  document.title = 'Flocki'
  monitorVueApp(createApp(ApexLanding)).mount('#app')
}
