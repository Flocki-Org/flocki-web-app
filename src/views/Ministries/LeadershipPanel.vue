<script setup lang="ts">
import { tr } from '@/i18n'
import { inject, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { accessError } from '@/api/access'
import { refreshAccessIdentity } from '@/accessSession'

type Member = { id: number; name: string; leader: boolean }
type Team = { id: number; name: string; canAssign: boolean; members: Member[] }
type Panel = { name: string; coordinators: Member[]; groups: Team[]; groupLeaders: boolean; study: boolean }
const props = defineProps<{ ministryId: number; standalone?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const axios = inject<AxiosInstance>('axios')!
const data = ref<Panel>()
const error = ref('')
const notice = ref('')
const busy = ref(false)
const choices = ref<Record<number, number | undefined>>({})
const leaders = (team: Team) => team.members.filter(m => m.leader)
const candidates = (team: Team) => team.members.filter(m => !m.leader)

async function load() {
  error.value = ''
  const id = props.ministryId
  try {
    const result = await axios.get<Panel>('/access/leadership/' + id)
    if (id === props.ministryId) data.value = result.data
  } catch (e) { error.value = accessError(e, 'Could not open leadership.') }
}
watch(() => props.ministryId, () => { data.value = undefined; choices.value = {}; void load() }, { immediate: true })

async function change(team: Team, member?: Member) {
  const person = member ?? candidates(team).find(item => item.id === choices.value[team.id])
  if (!person || busy.value) return
  const prompt = member ? 'End leadership for ' + person.name + '? They will stay in the group.'
    : 'Appoint ' + person.name + ' to lead ' + team.name + '?' +
      (data.value?.study ? ' This gives access to home addresses of current members of this study.' : '')
  if (!confirm(prompt)) return
  busy.value = true
  notice.value = error.value = ''
  try {
    await axios.put('/groups/' + team.id + '/members/' + person.id, { roleName: member ? 'Member' : 'Leader' })
    choices.value[team.id] = undefined
    notice.value = member ? tr('Leadership ended. Membership retained.') : tr('Group leader appointed.')
    await load()
    emit('changed')
    window.dispatchEvent(new Event('flocki-pinned-ministries-changed'))
    void refreshAccessIdentity(true).catch(() => {})
  } catch (e) { error.value = accessError(e, 'Could not update leadership.') }
  finally { busy.value = false }
}
</script>

<template>
  <section :class="standalone ? 'app-page' : 'space-y-4'">
    <h1 v-if="standalone">{{ data?.name }} {{ tr('· Leadership') }}</h1>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }} <button class="underline" @click="load">{{ tr('Reload') }}</button></p>
    <p v-else-if="!data" role="status">{{ tr('Loading leadership…') }}</p>
    <p v-if="notice" role="status" class="text-sm text-emerald-800">{{ notice }}</p>
    <template v-if="data">
      <div v-if="standalone" class="app-panel app-panel-pad my-4 py-4">
        <h2>{{ tr('Ministry coordinators') }}</h2>
        <p class="text-sm">{{ data.coordinators.map(p => p.name).join(', ') || tr('Unassigned') }}</p>
      </div>
      <div v-if="data.groupLeaders || data.groups.some(g => leaders(g).length)" class="app-panel app-panel-pad py-5">
        <h2>{{ tr('Group leaders') }}</h2>
        <p class="mb-3 text-sm text-slate-600">{{ tr('Choose existing members to lead each group. A group can have several leaders.') }}</p>
        <p v-if="!data.groupLeaders" class="text-sm text-amber-800">{{ tr('Review existing appointments before enabling new ones in Ministry access.') }}</p>
        <p v-if="!data.groups.length" class="text-sm text-slate-600">{{ tr('Create a group first.') }}</p>
        <article v-for="team in data.groups" :key="team.id" class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4">
          <div>
            <h3 class="font-semibold">{{ team.name }}</h3>
            <p v-if="!leaders(team).length" class="text-sm text-slate-500">{{ tr('Unassigned') }}</p>
            <p v-for="m in leaders(team)" :key="m.id" class="mt-1 flex items-center gap-4 text-sm">
              {{ m.name }}
              <button v-if="team.canAssign" class="text-sky-800 underline" :disabled="busy" @click="change(team, m)">{{ tr('End leadership') }}</button>
            </p>
          </div>
          <form v-if="data.groupLeaders && team.canAssign && candidates(team).length" class="flex flex-wrap items-center gap-2" @submit.prevent="change(team)">
            <select v-model="choices[team.id]" class="app-field max-w-56" :aria-label="tr('Choose a leader for ') + team.name" required>
              <option :value="undefined" disabled>{{ tr('Choose a member') }}</option>
              <option v-for="m in candidates(team)" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
            <button class="app-link-btn disabled:opacity-50" :disabled="busy || !choices[team.id]">{{ tr('Appoint leader') }}</button>
          </form>
          <p v-else-if="!team.members.length" class="text-sm text-slate-500">{{ tr('Add members in Groups first.') }}</p>
        </article>
      </div>
    </template>
  </section>
</template>
