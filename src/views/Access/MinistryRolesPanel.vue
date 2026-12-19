<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { axios } from '@/axios'
import { accessError, scopes, type Role } from '@/api/access'
import { refreshAccessIdentity } from '@/accessSession'

type Position = 'leader' | 'member'
interface Policy {
  key: string; label: string; ministry: string | null; active: boolean; revision: number
  leader: number[]; member: number[]; suggestedLeader: number[]; suggestedMember: number[]
  people: { id: number; name: string; position: Position }[]
}
const props = defineProps<{ initialType?: string }>()
const roles = ref<Role[]>([])
const policies = ref<Policy[]>([])
const policy = ref<Policy>()
const draft = ref<Record<Position, number[]>>({ leader: [], member: [] })
const positions = ['leader', 'member'] as const
const busy = ref(false)
const error = ref('')
const notice = ref('')
const names = (ids: number[]) => roles.value.filter(r => ids.includes(r.id)).map(r => r.name).join(', ') || 'None'
const recipients = (position: Position) => policy.value?.people.filter(p => p.position === position) ?? []
const changed = computed(() => policy.value && (!policy.value.revision || positions.some(p =>
  policy.value![p].length !== draft.value[p].length || policy.value![p].some(id => !draft.value[p].includes(id)))))
const selected = computed(() => roles.value.filter(r => positions.some(p => draft.value[p].includes(r.id))))
function choose(row?: Policy) {
  policy.value = row
  draft.value = { leader: [...(row?.leader ?? [])], member: [...(row?.member ?? [])] }
  notice.value = error.value = ''
}
function suggest() {
  if (!policy.value) return
  draft.value = { leader: [...policy.value.suggestedLeader], member: [...policy.value.suggestedMember] }
}
async function load() {
  busy.value = true
  try {
    const [r, p] = await Promise.all([axios.get<Role[]>('/access/roles'), axios.get<Policy[]>('/access/ministry-roles')])
    roles.value = r.data.filter(r => r.key !== 'superadmin')
    policies.value = p.data
    choose(p.data.find(row => row.key === (policy.value?.key || props.initialType || 'service-leading')) || p.data[0])
  } catch { error.value = 'Could not load ministry roles.' }
  finally { busy.value = false }
}
onMounted(load)
async function save() {
  const row = policy.value
  if (!row || busy.value || !changed.value) return
  if (!confirm('Apply roles for ' + row.label + ' to current and future participants?\nMinistry leaders — ' +
       names(draft.value.leader) + '\nMembers — ' + names(draft.value.member))) return
  busy.value = true
  error.value = notice.value = ''
  try {
    const { data } = await axios.put<Policy>('/access/ministry-roles/' + encodeURIComponent(row.key),
      { revision: row.revision, ...draft.value })
    policies.value = policies.value.map(p => p.key === row.key ? data : p)
    choose(data)
    notice.value = 'Ministry roles saved.'
    window.dispatchEvent(new Event('flocki-pinned-ministries-changed'))
    void refreshAccessIdentity(true).catch(() => {})
  } catch (err) { error.value = accessError(err, 'Could not save this mapping.') }
  finally { busy.value = false }
}
</script>

<template>
  <section class="app-panel space-y-5 p-5">
    <header>
      <h2 class="text-lg font-semibold">Ministry roles</h2>
      <p class="text-sm text-slate-600">Choose the access people inherit while they lead or belong to each ministry. Their individual roles stay in place.</p>
    </header>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }} <button class="underline" @click="load">Reload</button></p>
    <p v-if="notice" role="status" class="text-sm text-emerald-800">{{ notice }}</p>
    <div class="flex flex-wrap items-end gap-3">
      <label class="grow text-sm font-medium">Ministry type
        <select class="app-field mt-1" :disabled="busy" :value="policy?.key"
          @change="choose(policies.find(p => p.key === ($event.target as HTMLSelectElement).value))">
          <option v-for="row in policies" :key="row.key" :value="row.key">
            {{ row.label }} · {{ row.ministry || 'Not created' }} {{ row.revision ? '· Configured' : '' }}
          </option>
        </select>
      </label>
      <button class="app-link-btn" :disabled="busy" @click="suggest">Use suggested roles</button>
    </div>
    <form v-if="policy" class="space-y-4" @submit.prevent="save">
      <p v-if="!policy.revision" class="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">No mapping yet. Saving replaces the default roster access for appointed leaders. Select Ministry Coordinator to keep it.</p>
      <div class="grid gap-5 lg:grid-cols-2">
        <fieldset v-for="pos in positions" :key="pos" :disabled="busy" class="min-w-0 rounded-xl border border-slate-200 p-4">
          <legend class="px-1 font-semibold">{{ pos === 'leader' ? 'Ministry leaders' : 'Members' }}</legend>
          <p class="mb-3 text-sm text-slate-600">{{ pos === 'leader' ? 'People appointed to coordinate this ministry.' : 'Active group members and direct ministry members.' }}</p>
          <details v-if="recipients(pos).length" class="mb-3 text-sm text-sky-800">
            <summary class="cursor-pointer">{{ recipients(pos).length }} current participants</summary>
            <p class="mt-1">{{ recipients(pos).map(p => p.name).join(', ') }}</p>
          </details>
          <label v-for="role in roles" :key="role.id" class="flex cursor-pointer items-start gap-2 rounded-lg p-2 text-sm hover:bg-slate-50">
            <input v-model="draft[pos]" type="checkbox" class="mt-1 accent-sky-700" :value="role.id">
            <span>{{ role.name }}<span v-if="draft[pos].includes(role.id)" class="block text-xs text-slate-600">{{ role.description }}</span></span>
          </label>
        </fieldset>
      </div>
      <div v-if="selected.some(r => r.key === 'service-leader')" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        Service Leader can edit and finalise all services. Choose the rostered version to limit access to the services a person leads.
      </div>
      <p class="text-sm text-slate-600">Ministry Coordinator applies only to {{ policy.ministry || policy.label }}. A Superadmin must manage memberships granting additional roles.</p>
      <details v-if="selected.length" class="text-sm">
        <summary class="cursor-pointer font-medium text-sky-800">Review permissions and scope</summary>
        <div v-for="role in selected" :key="role.id" class="mt-2">
          <strong>{{ role.name }}</strong>
          <p v-for="grant in role.grants" :key="grant.permission + grant.scope">{{ grant.permission }} · {{ scopes[grant.scope] || grant.scope }}</p>
        </div>
      </details>
      <button class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="busy || !changed">Save ministry roles</button>
    </form>
  </section>
</template>
