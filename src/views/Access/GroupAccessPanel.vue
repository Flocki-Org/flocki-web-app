<script setup lang="ts">
import { tr } from '@/i18n'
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
  } catch { error.value = tr('Unable to load group access.') }
  finally { busy.value = false }
}
onMounted(load)
function choose(event:Event){
  const select = event.target as HTMLSelectElement
  if(changed.value && !confirm(tr('Discard unsaved changes?'))){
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
  if(!confirm(tr('Apply these roles to all current and future active members of ')+g.name+'? '+(names.join(', ') || tr('Remove all group roles.')))) return
  busy.value = true
  notice.value = error.value = ''
  try {
    const {data} = await axios.put('/access/group-roles/'+g.id,{roleIds:checked.value})
    g.roleIds = data.roleIds
    notice.value = tr('Group access saved.')
  } catch { error.value = tr('Could not save group roles. Check access and group status.') }
  finally { busy.value = false }
}
</script>
<template>
<section class="app-panel p-5 space-y-4">
  <GroupReview />
  <h2 class="font-semibold text-slate-900">{{ tr('Group access') }}</h2>
  <p class="text-sm text-slate-600">{{ tr('Configure standalone groups here. Ministry groups inherit their access from Ministry access. Active members inherit these roles while the group is active. Individual roles stay in place. Only a Superadmin can change membership or group status while roles are assigned.') }}</p>
  <label class="block text-sm font-medium">{{ tr('Group') }}
    <select class="mt-2 block w-full rounded-lg border border-slate-300 p-2" :disabled="busy" :value="selected ?? ''" @change="choose">
      <option disabled value="">{{ tr('Choose a group') }}</option>
      <option v-for="g in groups" :key="g.id" :value="g.id">{{g.name}} {{g.linked ? tr('· Review existing access') : ''}} · #{{g.id}} {{g.status==='active'?'':'· '+g.status}} · {{g.roleIds.length}} {{ tr('roles') }}</option>
    </select>
  </label>
  <form v-if="group" @submit.prevent="save">
    <p v-if="group.linked" class="mb-2 text-amber-900">{{ tr('This ministry group has earlier grants. Remove them after reviewing Ministry access.') }}</p>
    <fieldset :disabled="busy" class="grid gap-2 sm:grid-cols-2">
      <legend class="mb-2 font-semibold">{{ tr('Access roles') }}</legend>
      <label v-for="role in roles.filter(r => !group?.linked || group.roleIds.includes(r.id))" :key="role.id" class="flex gap-3 items-start rounded-lg border border-slate-200 p-3 text-sm">
        <input v-model="checked" type="checkbox" class="mt-1" :value="role.id" :disabled="group.status!=='active'&&!group.roleIds.includes(role.id)">
        <span><strong>{{role.name}}</strong><span class="block text-slate-600">{{role.description}}</span></span>
      </label>
    </fieldset>
    <button class="mt-4 rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50" :disabled="busy||!changed">{{ tr('Save group roles') }}</button>
  </form>
  <p v-if="notice" role="status">{{notice}}</p>
  <p v-if="error" role="alert">{{error}} <button v-if="!groups.length" @click="load">{{ tr('Retry') }}</button></p>
</section>
</template>
