<script setup lang="ts">
import type { Options } from "@/api/peopleFlows";
const props = defineProps<{ options: Options; locked?: boolean }>();
const emit = defineEmits<{ "update:options": [Options] }>();
const fields: Record<keyof Options, [string, string]> = {
  flexible: [
    "Allow steps to be completed in any order",
    "Mark a later step as complete while keeping the person at their first unfinished step.",
  ],
  repeat: [
    "Repeat enrolment",
    "Allow people to start again after completing or leaving a flow.",
  ],
  corrections: [
    "Progress corrections",
    "Managers can reopen the most recently completed step by giving a reason. No new notification is sent.",
  ],
  notifyActor: [
    "Notify the operator",
    "Include the person making the change if they are also a recipient.",
  ],
};
function toggle(key: keyof Options) {
  emit("update:options", { ...props.options, [key]: !props.options[key] });
}
</script>
<template>
  <label v-for="([name, hint], key) in fields" :key="key">
    <span
      ><strong>{{ name }}</strong
      >{{
        locked && key === "flexible"
          ? "Locked because enrolment has started."
          : hint
      }}</span
    >
    <input
      role="switch"
      type="checkbox"
      :aria-label="name"
      :checked="options[key]"
      :disabled="locked && key === 'flexible'"
      @change="toggle(key)"
    />
  </label>
</template>
<style scoped>
label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 17px 0;
  color: #506480;
  font-size: 14px;
  cursor: pointer;
}
label + label {
  border-top: 1px solid #e5ebf1;
}
strong {
  display: block;
  color: #1f334b;
  font-size: 15px;
  margin-bottom: 2px;
}
input {
  appearance: none;
  background: #8899ac;
  border: 0;
  border-radius: 15px;
  width: 42px;
  height: 24px;
  flex: none;
  cursor: pointer;
  margin: 0;
  padding: 3px;
}
input:before {
  content: "";
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
}
input:checked {
  background: var(--brand);
}
input:checked:before {
  transform: translateX(18px);
}
input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
