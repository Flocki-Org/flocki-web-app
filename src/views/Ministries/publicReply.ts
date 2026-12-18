import { createApp } from 'vue'
import '@/assets/base.css'
import RosterReply from './RosterReply.vue'

// A stale browser session must never redirect an invitation to login.
createApp(RosterReply).mount('#app')
