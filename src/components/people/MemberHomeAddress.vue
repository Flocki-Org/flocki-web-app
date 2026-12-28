<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, onMounted, inject } from 'vue'
import type { AxiosInstance } from 'axios'
import Dialog from '@/components/Widgets/Dialog.vue'
import AddressEntry from '@/components/AddressEntry.vue'
import { addressProblem, emptyAddress } from '@/addressForm'

const props = defineProps<{ member: { id: number; firstName: string; lastName: string }; editable: boolean }>()
const emit = defineEmits<{ close: [] }>()
const axios = inject<AxiosInstance>('axios')!
const address = ref(emptyAddress())
const ready = ref(false)
const saving = ref(false)
const error = ref('')
const path = `/people/${props.member.id}/home-address`

onMounted(async () => {
  try {
    const { data } = await axios.get(path)
    if (data) address.value = { ...emptyAddress(), ...data }
    ready.value = true
  } catch {
    error.value = tr('Could not load this address.')
  }
})

async function save() {
  error.value = addressProblem(address.value)
  if (error.value || !props.editable || !ready.value || saving.value) return
  saving.value = true
  try {
    await axios.put(path, address.value)
    emit('close')
  } catch {
    error.value = tr('Could not save this address.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog show :title="`${member.firstName} ${member.lastName} · Home address`" @close="emit('close')">
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="ready">
      <AddressEntry v-if="editable" v-model="address" />
      <p v-else>{{ [address.building, address.unit, [address.streetNumber, address.street].filter(Boolean).join(' '), address.suburb, address.city, address.postalCode].filter(Boolean).join(', ') || tr('No home address') }}</p>
    </template>
    <template #controls>
      <button class="app-link-btn" type="button" @click="emit('close')">{{ tr('Close') }}</button>
      <button v-if="editable && ready" class="app-link-btn" type="button" :disabled="saving" @click="save">{{ tr('Save address') }}</button>
    </template>
  </Dialog>
</template>
