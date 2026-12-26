import { monitorVueApp } from '@/monitoring'
import { createApp } from 'vue'
import '@/assets/base.css'
import RosterReply from './RosterReply.vue'

// A stale browser session must never redirect an invitation to login.
monitorVueApp(createApp(RosterReply)).mount('#app')
