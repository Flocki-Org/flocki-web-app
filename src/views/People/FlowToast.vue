<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, onUnmounted } from "vue";
import Icon from "./FlowIcon.vue";

const props = defineProps<{
  message: string;
  warning?: boolean;
  error?: boolean;
}>();
const emit = defineEmits<{ dismiss: [] }>();
let timer: ReturnType<typeof setTimeout> | undefined;
function pause() {
  clearTimeout(timer);
}
function resume() {
  pause();
  if (!props.warning && !props.error)
    timer = setTimeout(() => emit("dismiss"), 6000);
}
onMounted(resume);
onUnmounted(pause);
</script>

<template>
  <Teleport to="body">
    <div
      class="flowToast"
      :class="{ caution: warning || error }"
      @mouseenter="pause"
      @mouseleave="resume"
      @focusin="pause"
      @focusout="resume"
    >
      <span aria-hidden="true" class="mark">
        <template v-if="warning || error">!</template>
        <Icon v-else name="check" />
      </span>
      <span :role="error ? 'alert' : 'status'">{{ message }}</span>
      <button
        type="button"
        :aria-label="tr('Dismiss message')"
        @click="emit('dismiss')"
      >
        <Icon name="close" />
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.flowToast {
  position: fixed;
  z-index: 2000;
  bottom: calc(24px + env(safe-area-inset-bottom));
  right: 20px;
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  width: fit-content;
  max-width: min(460px, calc(100vw - 40px));
  padding: 12px 8px 12px 16px;
  background: #17334a;
  color: white;
  border-radius: 12px;
  box-shadow: 0 6px 24px #11263d38;
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
[role] {
  max-height: 40dvh;
  overflow-y: auto;
}
.mark,
button {
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
}
.mark {
  height: 26px;
  width: 26px;
  background: #9ee9d4;
  color: #104d43;
  font-weight: 700;
}
.caution .mark {
  background: #ffdb93;
  color: #734206;
}
button {
  color: inherit;
  background: transparent;
  border: 0;
  width: 40px;
  height: 40px;
  cursor: pointer;
}
button:hover,
button:focus-visible {
  background: #ffffff24;
}
</style>
