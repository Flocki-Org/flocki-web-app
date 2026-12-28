<script setup lang="ts">
import { tr } from '@/i18n'
import BookletPdfIcon from '@/components/worship/BookletPdfIcon.vue'
import CustomSongBooklet from '@/components/worship/CustomSongBooklet.vue'
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow">{{ tr('Booklet builder') }}</h1>
      <router-link class="app-link-btn" :to="{ name: 'songs' }">{{ tr('Song library') }}</router-link>
    </div>
    <div class="mx-auto w-full max-w-6xl space-y-5 px-4 pt-5 pb-10 sm:px-6 sm:pt-7 lg:px-8">
      <div class="flex items-start gap-4 rounded-2xl border border-indigo-100 bg-indigo-50 p-4 sm:p-6">
        <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-700 shadow-sm">
          <BookletPdfIcon class="h-6 w-6" />
        </span>
        <div>
          <h2 class="text-lg font-semibold text-slate-900">{{ tr('Create a song booklet') }}</h2>
          <p class="mt-1 text-sm leading-6 text-slate-600">{{ tr('Add songs in the order you’ll play them, then download the PDF that suits your part.') }}</p>
        </div>
      </div>
      <CustomSongBooklet />
    </div>
  </div>
</template>
