<script setup lang="ts">
import { tr } from '@/i18n'
import slackMark from '@/assets/slack-mark.svg'
import telegramMark from '@/assets/telegram-mark.svg'
import trelloMark from '@/assets/trello-mark.svg'

import { computed } from 'vue'
import { useNavigationMenu } from '@/composables/useNavigationMenu'

const { availableMenu } = useNavigationMenu()
const canManageRules = computed(() => availableMenu.value.some(section =>
  section.subMenu?.some(link => link.to.name === 'notification-rules')))

const integrations = [
  {
    name: 'Slack',
    icon: slackMark,
    route: 'slack-settings',
    description: 'Send Flocki notifications to Slack and manage shared People Flow tasks.',
  },
  {
    name: 'Telegram',
    icon: telegramMark,
    route: 'telegram-settings',
    description: 'Connect a church Telegram bot, link people, and map groups for notifications.',
  },
  {
    name: 'Trello',
    icon: trelloMark,
    route: 'trello-settings',
    description: 'Connect church Trello accounts and map ministry task boards.',
  },
] as const
</script>

<template>
  <main class="app-page">
    <header class="app-page-section mb-6">
      <p class="mb-1 text-sm font-medium text-slate-500">{{ tr('Settings') }}</p>
      <h1 class="text-2xl font-bold text-slate-800">{{ tr('Integrations') }}</h1>
      <p class="mt-2 max-w-lg text-sm text-slate-600">
        {{ tr('Connect Flocki to the tools your church already uses.') }}
      </p>
    </header>
    <ul class="app-page-section grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" :aria-label="tr('Available integrations')">
      <li v-for="integration in integrations" :key="integration.route" class="min-w-0">
        <RouterLink
          :to="{ name: integration.route }"
          :aria-label="`Open ${integration.name} settings`"
          class="group flex h-full flex-col items-start gap-3 rounded-xl border border-slate-200 bg-white p-5 text-slate-700 no-underline shadow-sm transition hover:border-sky-400 hover:shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          <img :src="integration.icon" alt="" width="32" height="32" class="h-8 w-8" />
          <div>
            <h2 class="text-lg font-semibold text-slate-800">{{ integration.name }}</h2>
            <p class="mt-1 text-sm leading-relaxed text-slate-600">{{ integration.description }}</p>
          </div>
          <span class="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-sky-700 group-hover:underline">
            {{ tr('Open settings') }} <span aria-hidden="true">→</span>
          </span>
        </RouterLink>
      </li>
    </ul>
    <p v-if="canManageRules" class="app-page-section mt-5 text-sm text-slate-700">
      {{ tr('Set recipients, email templates and delivery channels in') }}
      <RouterLink class="font-semibold text-sky-800 underline" :to="{ name: 'notification-rules' }">{{ tr('Notification rules') }}</RouterLink>.
    </p>
  </main>
</template>
