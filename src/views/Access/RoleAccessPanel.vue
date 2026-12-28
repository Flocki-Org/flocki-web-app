<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { hasPermission } from '@/accessSession'
import { accessApi, accessError, groupedPermissions, entityLabel, scopes, superadmin, type Grant, type Permission, type Role, type Scope } from '@/api/access'

const roles = ref<Role[]>([])
const catalogue = ref<Permission[]>([])
const selectedId = ref<number | null>(null)
const selected = computed(() => roles.value.find(role => role.id === selectedId.value))
const loading = ref(true)
const saving = ref(false)
const pageError = ref('')
const formError = ref('')
const notice = ref('')
const editing = ref(false)
const deleting = ref(false)
const name = ref('')
const description = ref('')
const search = ref('')
const query = computed(() => search.value.trim().toLowerCase())
const grants = ref<Grant[]>([])
const permissionLabels = computed(() => new Map(catalogue.value.map(permission => [permission.key, permission.label])))
const groups = computed(() => groupedPermissions(catalogue.value.filter(permission => !query.value ||
  [permission.label, permission.action, permission.key, entityLabel(permission.entity)].some(value => value.toLowerCase().includes(query.value)))))
const readGroups = computed(() => {
  const byKey = new Map(catalogue.value.map(permission => [permission.key, permission]))
  return (selected.value?.grants ?? []).reduce<Record<string, Grant[]>>((groups, grant) => {
    const entity = byKey.get(grant.permission)?.entity ?? grant.permission.split('.')[0] ?? 'Other'
    ;(groups[entity] ??= []).push(grant)
    return groups
  }, {})
})

function clearForm() {
  name.value = ''
  description.value = ''
  grants.value = []
  search.value = ''
  formError.value = ''
  notice.value = ''
  deleting.value = false
}
function choose(role: Role) {
  selectedId.value = role.id
  editing.value = false
  clearForm()
}
function edit(role?: Role, clone = false) {
  if (!hasPermission(role && !clone ? 'roles.edit' : 'roles.create', 'global') || (role && superadmin(role))) return
  clearForm()
  selectedId.value = clone ? null : (role?.id ?? null)
  editing.value = true
  if (role) {
    name.value = clone ? role.name + ' copy' : role.name
    description.value = role.description ?? ''
    grants.value = role.grants.map(grant => ({ ...grant }))
  }
}
function cancel() {
  editing.value = false
  if (!selected.value) selectedId.value = roles.value[0]?.id ?? null
  clearForm()
}
async function load() {
  loading.value = true
  pageError.value = ''
  try {
    const [roleList, permissions] = await Promise.all([accessApi.roles(), accessApi.permissions()])
    roles.value = roleList
    catalogue.value = permissions.map(p => ({ ...p, scopes: p.scopes.filter(s => s !== 'led_group') })).filter(p => p.scopes.length)
    if (!selected.value) selectedId.value = roles.value[0]?.id ?? null
  } catch (err) {
    pageError.value = accessError(err, 'Could not load roles and permissions.')
  } finally {
    loading.value = false
  }
}
onMounted(load)

function selectedGrant(key: string) {
  const matching = grants.value.filter(grant => grant.permission === key)
  return matching.length > 1 ? 'multiple' : matching[0]?.scope ?? ''
}
function changeGrant(permission: Permission, scope?: Scope) {
  grants.value = [
    ...grants.value.filter(grant => grant.permission !== permission.key),
    ...(scope ? [{ permission: permission.key, scope }] : []),
  ]
}
function toggle(permission: Permission, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  const defaultScope = permission.scopes.find(scope => scope !== 'global') ?? permission.scopes[0]
  changeGrant(permission, checked ? defaultScope : undefined)
}
function updateScope(permission: Permission, event: Event) {
  const scope = (event.target as HTMLSelectElement).value
  if (permission.scopes.includes(scope as Scope)) changeGrant(permission, scope as Scope)
}
async function save() {
  if (!hasPermission(selected.value ? 'roles.edit' : 'roles.create', 'global') || saving.value || !name.value.trim() || (selected.value && superadmin(selected.value))) return
  saving.value = true
  formError.value = ''
  try {
    const role = await accessApi.saveRole({ name: name.value.trim(), description: description.value.trim() || null, grants: grants.value }, selectedId.value ?? undefined)
    if (roles.value.some(item => item.id === role.id)) roles.value = roles.value.map(item => item.id === role.id ? role : item)
    else roles.value = [...roles.value, role]
    choose(role)
    notice.value = tr('Role saved.')
  } catch (err) {
    formError.value = accessError(err, 'Could not save the role.')
  } finally {
    saving.value = false
  }
}
async function remove() {
  const role = selected.value
  if (!hasPermission('roles.delete', 'global') || !role || role.system || !deleting.value || saving.value) return
  saving.value = true
  formError.value = ''
  try {
    await accessApi.deleteRole(role.id)
    roles.value = roles.value.filter(item => item.id !== role.id)
    cancel()
    notice.value = tr('Role deleted.')
  } catch (err) {
    formError.value = accessError(err, 'Could not delete the role. Check whether it is still assigned to a person.')
  } finally {
    saving.value = false
    deleting.value = false
  }
}
</script>

<template>
  <section :aria-label="tr('Roles and permissions')">
    <p v-if="loading" class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600" role="status">{{ tr('Loading roles…') }}</p>
    <div v-else-if="pageError" class="rounded-xl border border-slate-200 bg-white p-5" role="alert">
      <p class="text-sm text-red-700">{{ pageError }}</p>
      <button type="button" class="app-link-btn mt-2" @click="load">{{ tr('Try again') }}</button>
    </div>
    <div v-else class="grid items-start gap-4 lg:grid-cols-[minmax(230px,0.82fr)_minmax(0,2fr)]">
      <aside class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 class="font-semibold text-slate-900">{{ tr('Roles') }}</h2>
          <button v-if="hasPermission('roles.create', 'global')" type="button" class="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-800" :disabled="saving" @click="edit()">{{ tr('New role') }}</button>
        </div>
        <ul class="space-y-1.5">
          <li v-for="role in roles" :key="role.id">
            <button type="button" :disabled="saving" :aria-pressed="selectedId === role.id"
              class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50"
              :class="selectedId === role.id ? 'bg-indigo-50 font-semibold text-indigo-900' : 'text-slate-700'" @click="choose(role)">
              <span class="min-w-0 break-words">{{ role.name }}</span>
              <span v-if="superadmin(role)" class="shrink-0 rounded-full bg-indigo-100 px-2 py-1 text-[11px] font-semibold text-indigo-800">{{ tr('Protected') }}</span>
              <span v-else class="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">{{ role.system ? tr('Starter') : tr('Custom') }}</span>
            </button>
          </li>
        </ul>
      </aside>

      <div class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <p v-if="notice" role="status" class="mb-3 text-sm text-emerald-700">{{ notice }}</p>
        <form v-if="editing" class="space-y-4" @submit.prevent="save">
          <header class="flex items-start justify-between gap-3">
            <div><h2 class="text-xl font-bold text-slate-950">{{ selected ? tr('Edit role') : tr('Create a custom role') }}</h2>
              <p class="mt-1 text-sm text-slate-600">{{ tr('Pick the actions this role allows and which records they apply to.') }}</p></div>
            <button type="button" :disabled="saving" class="app-link-btn shrink-0" @click="cancel">{{ tr('Cancel') }}</button>
          </header>
          <label class="block text-sm font-semibold text-slate-800">{{ tr('Role name') }}<input v-model="name" maxlength="100" required class="app-field mt-1" :placeholder="tr('e.g. Music Librarian')"></label>
          <label class="block text-sm font-semibold text-slate-800">{{ tr('Description') }} <span class="font-normal text-slate-500">{{ tr('(optional)') }}</span><textarea v-model="description" maxlength="400" rows="2" class="app-field mt-1" :placeholder="tr('What is this role for?')"></textarea></label>
          <label class="block text-sm font-semibold text-slate-800">{{ tr('Find permissions') }}<input v-model="search" type="search" class="app-field mt-1" :placeholder="tr('Filter by module or action')"></label>
          <p v-if="!groups.length" class="text-sm text-slate-600">{{ tr('No permissions match this filter.') }}</p>
          <details v-for="([entity, permissions]) in groups" :key="entity" :open="!!query || undefined" class="rounded-lg border border-slate-200">
            <summary class="cursor-pointer px-3 py-2.5 text-sm font-semibold text-slate-800">
              {{ entityLabel(entity) }}
              <span class="ml-2 text-xs font-normal text-slate-500">{{ permissions.filter(permission => selectedGrant(permission.key)).length }} {{ tr('selected') }}</span>
            </summary>
            <ul class="divide-y divide-slate-100 border-t border-slate-100 px-3">
              <li v-for="permission in permissions" :key="permission.key" class="flex flex-wrap items-center justify-between gap-2 py-2">
                <label class="flex min-w-0 items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" :checked="!!selectedGrant(permission.key)" class="mt-0.5 size-4 shrink-0 accent-indigo-700" @change="toggle(permission, $event)">
                  <span>{{ tr(permission.label) }}</span>
                </label>
                <select v-if="selectedGrant(permission.key) && (permission.scopes.length > 1 || selectedGrant(permission.key) === 'multiple')"
                  :value="selectedGrant(permission.key)" :aria-label="tr('Scope for ') + permission.label"
                  class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700" @change="updateScope(permission, $event)">
                  <option v-if="selectedGrant(permission.key) === 'multiple'" value="multiple" disabled>{{ tr('Multiple scopes') }}</option>
                  <option v-for="scope in permission.scopes" :key="scope" :value="scope">{{ scopes[scope] ?? scope }}</option>
                </select>
              </li>
            </ul>
          </details>
          <p v-if="formError" role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-800">{{ formError }}</p>
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
            <span class="text-sm text-slate-600">{{ grants.length }} {{ grants.length === 1 ? 'grant' : 'grants' }}</span>
            <button type="submit" :disabled="saving || !name.trim()" class="rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">{{ saving ? tr('Saving…') : tr('Save role') }}</button>
          </div>
        </form>

        <template v-else-if="selected">
          <header class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0"><p class="text-xs font-semibold uppercase tracking-wide text-indigo-700">{{ superadmin(selected) ? tr('Protected role') : selected.system ? tr('Starter role') : tr('Custom role') }}</p>
              <h2 class="mt-1 break-words text-xl font-bold text-slate-950">{{ selected.name }}</h2>
              <p v-if="selected.description" class="mt-1 break-words text-sm text-slate-600">{{ selected.description }}</p>
            </div>
            <div v-if="!superadmin(selected)" class="flex flex-wrap gap-2">
              <button v-if="hasPermission('roles.create', 'global')" type="button" class="app-link-btn" @click="edit(selected, true)">{{ tr('Copy role') }}</button>
              <button v-if="!selected.system && hasPermission('roles.edit', 'global')" type="button" class="app-link-btn" @click="edit(selected)">{{ tr('Edit role') }}</button>
            </div>
          </header>
          <div v-if="superadmin(selected)" class="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-950">{{ tr('Full access, including user management and private sermon material. Flocki protects the last active Superadmin.') }}</div>
          <div v-else class="mt-5 space-y-4">
            <p v-if="selected.system" class="text-sm text-slate-600">{{ tr('Flocki restores starter permissions at startup.') }} <span v-if="hasPermission('roles.create', 'global')">{{ tr('Use Copy role to create an editable role. Existing assignments stay with the starter role.') }}</span></p>
            <div v-for="(entries, entity) in readGroups" :key="entity" class="rounded-xl border border-slate-200 px-3 py-2.5">
              <h3 class="mb-2 text-sm font-semibold text-slate-800">{{ entityLabel(entity) }}</h3>
              <div class="flex flex-wrap gap-1.5">
                <span v-for="grant in entries" :key="grant.permission + ':' + grant.scope" class="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                  {{ permissionLabels.get(grant.permission) ?? grant.permission }} <span class="text-slate-500">· {{ scopes[grant.scope] ?? grant.scope }}</span>
                </span>
              </div>
            </div>
            <p v-if="!selected.grants.length" class="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{{ tr('This role grants no permissions.') }}</p>
          </div>
          <div v-if="!selected.system && hasPermission('roles.delete', 'global')" class="mt-5 border-t border-slate-200 pt-4">
            <button v-if="!deleting" type="button" class="text-sm font-semibold text-red-700 hover:underline" @click="deleting = true">{{ tr('Delete role') }}</button>
            <div v-else class="space-y-2">
              <p class="text-sm text-slate-700">{{ tr('Delete') }} {{ selected.name }}{{ tr('? This cannot be undone.') }}</p>
              <button type="button" :disabled="saving" class="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white" @click="remove">{{ tr('Delete this role') }}</button>
              <button type="button" :disabled="saving" class="app-link-btn ml-2" @click="deleting = false">{{ tr('Cancel') }}</button>
            </div>
            <p v-if="formError" class="mt-2 text-sm text-red-700" role="alert">{{ formError }}</p>
          </div>
        </template>
        <p v-else class="text-sm text-slate-600">{{ tr('Choose a role to see its permissions, or create a custom role.') }}</p>
      </div>
    </div>
  </section>
</template>
