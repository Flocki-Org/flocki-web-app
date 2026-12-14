<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { axios } from '@/axios'
import MemberAreaMap, { type MemberArea } from '@/components/people/MemberAreaMap.vue'

type Kind = 'ministries' | 'groups'
type Choice = { id: number; name: string }
type Choices = Record<Kind, Choice[]>
type MemberMap = { name: string; unplaced: number; areas: MemberArea[] }
const router = useRouter()
const route = useRoute()
const choices = ref<Choices>({ groups: [], ministries: [] })
const data = ref<MemberMap | null>(null)
const busy = ref(false)
const error = ref('')
const mapVersion = ref(0)
const directory = computed(() => route.name === 'people-address-map')
const ministryId = computed(() => route.params.ministryId)
const selected = computed(() => {
  if (directory.value) return 'people'
  if (ministryId.value) {
    if (route.params.groupId) return 'groups/' + route.params.groupId
    if (choices.value.ministries.length) return 'ministries/' + ministryId.value
    if (choices.value.groups.length === 1) return 'groups/' + choices.value.groups[0].id
    return ''
  }
  return route.params.kind && route.params.id ? `${route.params.kind}/${route.params.id}` : ''
})
let request: AbortController | undefined

async function load() {
  request?.abort()
  const current = new AbortController()
  request = current
  busy.value = true
  error.value = ''
  data.value = null
  choices.value = { groups: [], ministries: [] }
  try {
    if (!directory.value) {
      const index = await axios.get<Choices>('/member-maps', {
        params: { department_id: ministryId.value }, signal: current.signal,
      })
      if (current.signal.aborted) return
      choices.value = index.data
      if (ministryId.value && route.params.groupId &&
          !index.data.groups.some(group => String(group.id) === route.params.groupId)) {
        error.value = 'This group map is unavailable in this ministry.'
        return
      }
    }
    if (selected.value) {
      const map = await axios.get<MemberMap>('/member-maps/' + selected.value, { signal: current.signal })
      if (current.signal.aborted) return
      data.value = map.data
    }
    mapVersion.value++
  } catch (err) {
    if (current.signal.aborted) return
    const status = (err as { response?: { status: number } }).response?.status
    error.value = status === 403 ? 'Your account does not have access to this map.' : status === 404 ? 'Map unavailable.' : 'Could not load member locations.'
  } finally { if (!current.signal.aborted) busy.value = false }
}
function selectMap(event: Event) {
  const [kind, id] = (event.target as HTMLSelectElement).value.split('/')
  if (ministryId.value) {
    void router.push({ name: 'ministry-address-map', params: { ministryId: ministryId.value, groupId: kind === 'groups' ? id : '' } })
  } else {
    void router.push({ name: 'member-maps', params: { kind, id } })
  }
}
function visibility() {
  if (document.visibilityState === 'visible') void load()
}
watch(() => route.fullPath, load, { immediate: true })
onMounted(() => document.addEventListener('visibilitychange', visibility))
onBeforeUnmount(() => { request?.abort(); document.removeEventListener('visibilitychange', visibility) })
</script>
<template>
  <div class="app-page">
    <header class="app-page-header"><h1>{{ data ? data.name + ' · Address map' : (directory || ministryId ? 'Address map' : 'Address maps') }}</h1></header>
    <div class="app-page-section space-y-4">
      <label v-if="!error && (choices.groups.length + choices.ministries.length > 1 || (!selected && choices.groups.length))" class="block max-w-md">
        <span class="app-label">{{ choices.ministries.length ? 'Ministry or group' : 'Group' }}</span>
        <select class="app-field" :value="selected" @change="selectMap">
          <option value="" disabled>Choose a map</option>
          <optgroup v-if="choices.ministries.length" label="Ministries">
            <option v-for="item in choices.ministries" :key="item.id" :value="'ministries/' + item.id">{{ item.name }}</option>
          </optgroup>
          <optgroup v-if="choices.groups.length" label="Groups">
            <option v-for="item in choices.groups" :key="item.id" :value="'groups/' + item.id">{{ item.name }}</option>
          </optgroup>
        </select>
      </label>
      <p v-if="busy" role="status">Loading member locations…</p>
      <p v-else-if="error" role="alert">{{ error }} <button class="app-link-btn" @click="load">Try again</button> <RouterLink v-if="selected && !directory && !ministryId" class="app-link-btn" :to="{name:'member-maps'}">All maps</RouterLink></p>
      <template v-else-if="data">
        <p v-if="data.areas.length" class="text-sm text-gray-600">Shaded areas show approximate locations. Select an area or a name to see its members.</p>
        <MemberAreaMap v-if="data.areas.length" :key="mapVersion" :areas="data.areas" />
        <p v-else>No member locations to display.</p>
        <p v-if="data.unplaced" class="text-sm text-gray-600">{{ data.unplaced }} {{ data.unplaced === 1 ? 'member has' : 'members have' }} no usable map location.</p>
      </template>
      <p v-else-if="!choices.groups.length && !choices.ministries.length">No active groups or ministries available.</p>
    </div>
  </div>
</template>
