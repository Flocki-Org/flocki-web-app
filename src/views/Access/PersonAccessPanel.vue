<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { hasPermission } from '@/accessSession'
import { accessApi, accessError, entityLabel, scopes, superadmin, type Permission, type PersonAccess, type Role } from '@/api/access'
import AccessPersonPicker, { type PersonChoice } from './AccessPersonPicker.vue'

const props = defineProps<{ initialPerson?: PersonChoice }>()
const person = ref<PersonChoice>()
const roleChoices = ref<Role[]>([])
const permissions = ref<Permission[]>([])
const access = ref<PersonAccess>()
const checkedRoleIds = ref<number[]>([])
const busy = ref(false)
const loading = ref(false)
const error = ref('')
const notice = ref('')
let sequence = 0

const personName = computed(() => [person.value?.preferredName || person.value?.firstName, person.value?.lastName].filter(Boolean).join(' ') || access.value?.personName || person.value?.email || 'Person #' + person.value?.id)
const permissionByKey = computed(() => new Map(permissions.value.map(permission => [permission.key, permission])))
const changed = computed(() => {
  const saved = new Set(access.value?.roleIds ?? [])
  return saved.size !== checkedRoleIds.value.length || checkedRoleIds.value.some(id => !saved.has(id))
})
const inherited = computed(() => access.value?.roles.filter(r => !access.value?.roleIds.includes(r.id)).map(r => r.name).join(', '))
const effective = computed(() => [...(access.value?.effectivePermissions ?? [])].sort((a, b) => a.permission.localeCompare(b.permission) || a.scope.localeCompare(b.scope)))

function restore(selection: PersonAccess) {
  access.value = selection
  checkedRoleIds.value = [...selection.roleIds]
}
async function choose(selected: PersonChoice) {
  const ticket = ++sequence
  person.value = selected
  access.value = undefined
  checkedRoleIds.value = []
  loading.value = true
  error.value = ''
  notice.value = ''
  try {
    const [entry, roles, catalogue] = await Promise.all([accessApi.person(selected.id), accessApi.roles(), accessApi.permissions()])
    if (ticket === sequence) {
      roleChoices.value = roles.filter(r => !r.grants?.some(g => ['ministry', 'led_group'].includes(g.scope)))
      permissions.value = catalogue
      restore(entry)
    }
  } catch (err) {
    if (ticket === sequence) error.value = accessError(err, 'Could not load this person’s access.')
  } finally {
    if (ticket === sequence) loading.value = false
  }
}
onMounted(() => { if (props.initialPerson) void choose(props.initialPerson) })
watch(() => props.initialPerson?.id, () => { if (props.initialPerson && person.value?.id !== props.initialPerson.id) void choose(props.initialPerson) })
function clear() {
  ++sequence
  person.value = undefined
  loading.value = false
  access.value = undefined
  error.value = ''
  notice.value = ''
}
async function save() {
  const id = person.value?.id
  if (!hasPermission('roles.assign', 'global') || id == null || busy.value || !changed.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    restore(await accessApi.savePerson(id, checkedRoleIds.value))
    notice.value = tr('Role assignments saved.')
  } catch (err) {
    error.value = accessError(err, 'Could not update the role assignments.')
  } finally {
    busy.value = false
  }
}
function sources(permission: string, wantedScope: string) {
  return access.value?.roles.filter(role => superadmin(role) || role.grants.some(grant => grant.permission === permission && grant.scope === wantedScope)).map(role => role.name).join(', ') ?? ''
}
</script>
<template>
  <section class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" :aria-label="tr('People and effective access')">
    <h2 class="text-xl font-bold text-slate-950">{{ tr('People and access') }}</h2>
    <p class="mt-1 text-sm text-slate-600">{{ tr('Assign roles to anyone in the directory. For people who already have an account, changes apply on their next request.') }}</p>
    <div v-if="!person" class="mt-4 max-w-xl"><AccessPersonPicker :label="tr('Find someone to manage')" @select="choose" /></div>
    <template v-else>
      <div class="my-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
        <div class="min-w-0"><h3 class="break-words font-semibold text-slate-900">{{ personName }}</h3><p v-if="person.email" class="break-all text-sm text-slate-600">{{ person.email }}</p></div>
        <button type="button" :disabled="busy" class="app-link-btn" @click="clear">{{ tr('Choose someone else') }}</button>
      </div>
      <p v-if="loading" class="text-sm text-slate-600" role="status">{{ tr('Loading this person’s access…') }}</p>
      <p v-if="error" class="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{{ error }} <button v-if="!access" type="button" class="font-semibold underline" @click="choose(person)">{{ tr('Try again') }}</button></p>
      <template v-if="access">
        <section v-if="access" class="mb-4 rounded-xl bg-slate-50 p-4 text-sm">
          <h3 class="font-semibold">{{ tr('Church responsibilities') }}</h3>
          <p v-if="!access.responsibilities?.length" class="text-slate-600">{{ tr('No active ministry appointments or memberships.') }}</p>
          <p v-for="(item, index) in access.responsibilities" :key="index" class="mt-1">
            {{ item.ministry }}{{ item.groupName ? ' / ' + item.groupName : '' }} ·
            {{ item.position === 'leader' ? tr('Coordinator') : item.position === 'group_lead' ? tr('Group leader') : item.identityLabel || tr('Member') }}
          </p>
        </section>
        <h3 class="mb-1 font-semibold">{{ tr('Flocki access') }}</h3>
        <p v-for="(source, index) in access?.ministrySources" :key="index" class="mb-2 text-sm text-slate-700">
          <strong>{{ access?.roles.find(r => r.id === source.roleId)?.name }}</strong> · {{ [source.ministry, source.groupName].filter(Boolean).join(' / ') }} ·
          {{ source.position === 'leader' ? tr('Coordinator') : source.position === 'group_lead' ? tr('Group leader') : tr('Membership') }}
          <RouterLink v-if="source.groupId && hasPermission('groups.view')" class="text-sky-800 underline" :to="{name:'group',params:{id:source.groupId}}">{{ tr('View group') }}</RouterLink>
          <RouterLink v-else-if="source.departmentId && hasPermission('departments.view')" class="text-sky-800 underline" :to="{name:'ministry',params:{id:source.departmentId}}">{{ tr('View ministry') }}</RouterLink>
        </p>
        <p v-if="inherited" class="mb-4 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">{{ tr('Inherited roles —') }} {{ inherited }}{{ tr('. The checkboxes below control individual roles only.') }}</p>
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <form class="rounded-xl border border-slate-200 p-4" @submit.prevent="save">
            <fieldset class="space-y-2" :disabled="busy || !hasPermission('roles.assign', 'global')">
              <legend class="mb-2 font-semibold text-slate-900">{{ tr('Assigned roles') }}</legend>
              <label v-for="role in roleChoices" :key="role.id" class="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50">
                <input v-model="checkedRoleIds" type="checkbox" :value="role.id" class="mt-0.5 size-4 shrink-0 accent-indigo-700">
                <span class="min-w-0"><span class="block break-words text-sm font-semibold text-slate-800">{{ role.name }}</span>
                  <span v-if="role.description" class="block break-words text-xs text-slate-600">{{ role.description }}</span></span>
              </label>
            </fieldset>
            <p v-if="notice" class="mt-3 text-sm text-emerald-800" role="status">{{ notice }}</p>
            <button v-if="hasPermission('roles.assign', 'global')" type="submit" :disabled="!changed || busy" class="mt-4 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-45">{{ busy ? tr('Saving…') : tr('Save role assignments') }}</button>
          </form>
          <div class="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <h3 class="font-semibold text-slate-950">{{ tr('Effective access') }}</h3>
            <p class="mt-1 text-sm text-slate-600">{{ tr('What the saved roles currently allow. Multiple roles combine their grants.') }}</p>
            <p v-if="!effective.length" class="mt-3 text-sm text-slate-700">{{ tr('No permissions granted.') }}</p>
            <ul v-else class="mt-2 max-h-96 divide-y divide-indigo-100 overflow-auto pr-2">
              <li v-for="grant in effective" :key="grant.permission + ':' + grant.scope" class="flex flex-wrap justify-between gap-1 py-2 text-sm text-slate-800">
                <div class="min-w-0">
                  <p class="break-words font-medium">{{ permissionByKey.get(grant.permission)?.label ?? grant.permission }}</p>
                  <p class="break-words text-xs text-slate-600">{{ entityLabel(permissionByKey.get(grant.permission)?.entity ?? grant.permission.split('.')[0] ?? '') }}<template v-if="sources(grant.permission, grant.scope)"> · {{ sources(grant.permission, grant.scope) }}</template></p>
                </div>
                <span class="text-xs font-medium text-indigo-800">{{ scopes[grant.scope] ?? grant.scope }}</span>
              </li>
            </ul>
          </div>
        </div>
      </template>
    </template>
  </section>
</template>
