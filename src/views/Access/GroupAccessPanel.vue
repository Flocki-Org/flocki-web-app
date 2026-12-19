<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import GroupReview from './GroupReview.vue'
import { axios } from '@/axios'

type Group = { id:number; name:string; status:string; linked?:boolean; roleIds:number[] }
type Role = { id:number; name:string; key:string; description:string; grants?: {scope:string}[] }
const groups = ref<Group[]>([])
const roles = ref<Role[]>([])
const selected = ref<number>()
const group = computed(() => groups.value.find(g => g.id === selected.value))
const checked = ref<number[]>([])
const busy = ref(false)
const error = ref('')
const notice = ref('')
const changed = computed(() => {
  const saved = group.value?.roleIds ?? []
  return saved.length !== checked.value.length || saved.some(id => !checked.value.includes(id))
})
async function load(){
  busy.value = true
  error.value = ''
  try {
    const [g,r] = await Promise.all([axios.get<Group[]>('/access/group-roles'),axios.get<Role[]>('/access/roles')])
    groups.value = g.data
    roles.value = r.data.filter(role => role.key !== 'superadmin' && !role.grants?.some(g => ['ministry', 'led_group'].includes(g.scope)))
  } catch { error.value = 'Unable to load group access.' }
  finally { busy.value = false }
}
onMounted(load)
function choose(event:Event){
  const select = event.target as HTMLSelectElement
  if(changed.value && !confirm('Discard unsaved changes?')){
    select.value = String(selected.value)
    return
  }
  selected.value = Number(select.value)
  checked.value = [...(group.value?.roleIds ?? [])]
  notice.value = error.value = ''
}
async function save(){
  const g = group.value
  if(!g || !changed.value || busy.value) return
  const names = roles.value.filter(r => checked.value.includes(r.id)).map(r => r.name)
  if(!confirm('Apply these roles to all current and future active members of '+g.name+'? '+(names.join(', ') || 'Remove all group roles.'))) return
  busy.value = true
  notice.value = error.value = ''
  try {
    const {data} = await axios.put('/access/group-roles/'+g.id,{roleIds:checked.value})
    g.roleIds = data.roleIds
    notice.value = 'Group access saved.'
  } catch { error.value = 'Could not save group roles. Check access and group status.' }
  finally { busy.value = false }
}
</script>
<template>
<section class="app-panel p-5 space-y-4">
  <GroupReview />
  <h2 class="font-semibold text-slate-900">Group access</h2>
  <p class="text-sm text-slate-600">Configure standalone groups here. Ministry groups inherit their access from Ministry access. Active members inherit these roles while the group is active. Individual roles stay in place. Only a Superadmin can change membership or group status while roles are assigned.</p>
  <label class="block text-sm font-medium">Group
    <select class="mt-2 block w-full rounded-lg border border-slate-300 p-2" :disabled="busy" :value="selected ?? ''" @change="choose">
      <option disabled value="">Choose a group</option>
      <option v-for="g in groups" :key="g.id" :value="g.id">{{g.name}} {{g.linked ? '· Review existing access' : ''}} · #{{g.id}} {{g.status==='active'?'':'· '+g.status}} · {{g.roleIds.length}} roles</option>
    </select>
  </label>
  <form v-if="group" @submit.prevent="save">
    <p v-if="group.linked" class="mb-2 text-amber-900">This ministry group has earlier grants. Remove them after reviewing Ministry access.</p>
    <fieldset :disabled="busy" class="grid gap-2 sm:grid-cols-2">
      <legend class="mb-2 font-semibold">Access roles</legend>
      <label v-for="role in roles.filter(r => !group?.linked || group.roleIds.includes(r.id))" :key="role.id" class="flex gap-3 items-start rounded-lg border border-slate-200 p-3 text-sm">
        <input v-model="checked" type="checkbox" class="mt-1" :value="role.id" :disabled="group.status!=='active'&&!group.roleIds.includes(role.id)">
        <span><strong>{{role.name}}</strong><span class="block text-slate-600">{{role.description}}</span></span>
      </label>
    </fieldset>
    <button class="mt-4 rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50" :disabled="busy||!changed">Save group roles</button>
  </form>
  <p v-if="notice" role="status">{{notice}}</p>
  <p v-if="error" role="alert">{{error}} <button v-if="!groups.length" @click="load">Retry</button></p>
</section>
</template>
