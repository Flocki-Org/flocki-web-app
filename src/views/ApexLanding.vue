<script setup lang="ts">
import { language, tr, setLanguage } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import flockiLogo from '@/assets/flocki_logo.jpg'
</script>

<template>
  <div class="flex min-h-full flex-col bg-white text-gray-900 lg:flex-row">
    <div class="flex w-full flex-col p-5 sm:p-8 lg:w-2/5">
      <div class="flex items-center gap-2.5">
        <img class="h-10 w-10 rounded-md object-cover" :src="flockiLogo" alt="Flocki">
        <span class="text-lg font-semibold tracking-tight">Flocki</span>
        <LanguageChoice class="ml-auto" :model-value="language" @update:model-value="setLanguage" />
      </div>
      <div class="mx-auto w-full max-w-md flex-1">
        <h1 class="mt-10 text-center text-3xl font-semibold tracking-tight sm:mt-16 lg:mt-20">{{ tr('A church workspace') }}</h1>
        <p class="mt-4 text-center text-sm leading-6 text-gray-600">
          {{ tr('Flocki keeps people, worship, services, rotas, and the church website in one place for the team that runs them.') }}
        </p>
        <p class="mt-4 text-center text-sm leading-6 text-gray-600">
          {{ tr('Each church uses its own Flocki address, such as') }}
          <span class="font-medium text-sky-700">citychurch.flocki.cloud</span>.
        </p>
        <p class="mt-8 text-center text-sm text-gray-500">
          {{ tr('Open the address your church already uses. This page does not sign anyone in.') }}
        </p>
      </div>
    </div>
    <div
      class="hidden min-h-48 flex-1 bg-cover bg-no-repeat bg-[url('@/assets/signin-background.jpg')] sm:min-h-64 lg:block lg:w-3/5 lg:min-h-full"
      role="presentation"
      aria-hidden="true"
    ></div>
  </div>
</template>
