<script setup lang="ts">
const paths = {
  register: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6",
  trend: "M5 20v-7m7 7V4m7 16V9",
  people:
    "M3 20v-2a5 5 0 0110 0v2M8 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7M15 4a3 3 0 010 6m1 3a5 5 0 015 5v2",
  calendar: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
  clock: "M21 12a9 9 0 11-18 0 9 9 0 0118 0M12 7v5l3 2",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  next: "M9 6l6 6-6 6",
  search: "M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6",
  tick: "M4 12l5 5L20 6",
  cross: "M6 6l12 12M6 18L18 6",
  apology: "M4 4h16v13H9l-5 4zM8 9h8m-8 4h4",
  add: "M5 12h14M12 5v14",
  person: "M3 20a6 6 0 0112 0M9 11a4 4 0 110-8 4 4 0 010 8M16 10h6m-3-3v6",
  note: "M5 3h14v13l-5 5H5zM14 21v-5h5M9 8h6m-6 4h4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  edit: "M4 16L16 4l4 4L8 20H4zM13 7l4 4",
  undo: "M4 10h10a6 6 0 010 12M4 10l5-5m-5 5 5 5",
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template>
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="name === 'more' ? 4 : 1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
