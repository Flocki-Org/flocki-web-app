<script setup lang="ts">
import CustomSongBooklet from '@/components/worship/CustomSongBooklet.vue'
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow">Booklet builder</h1>
      <router-link class="app-link-btn" :to="{ name: 'songs' }">Song library</router-link>
    </div>
    <div class="app-page-section mx-auto max-w-4xl space-y-4">
      <p class="text-sm text-slate-600">Choose songs, arrange them in playing order, then download the PDF you need.</p>
      <CustomSongBooklet />
    </div>
  </div>
</template>
