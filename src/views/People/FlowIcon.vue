<script setup lang="ts">
const paths = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  back: "M20 12H4m7-7-7 7 7 7",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  check: "M4 12l5 5L20 6",
  user: "M16 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 8v6m-3-3h6",
  group:
    "M16 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8m2 3q4 1 4 7",
  role: "M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6",
  bell: "M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  sliders:
    "M3 7h4m6 0h8M3 17h9m6 0h3M13 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
  flow: "M3 3h6v6H3zM15 15h6v6h-6zM6 9v6q0 3 3 3h6",
  edit: "M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4",
  grip: "M9 5v1m0 5v1m0 5v1m6-13v1m0 5v1m0 5v1",
};
defineProps<{ name: keyof typeof paths }>();
</script>
<template>
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linejoin="round"
    stroke-linecap="round"
    style="flex: none"
  >
    <path :d="paths[name]" />
  </svg>
</template>
