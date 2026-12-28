<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { accessIdentity, hasPermission } from '@/accessSession'
import MinistryRolesPanel from './MinistryRolesPanel.vue'
import GroupAccessPanel from './GroupAccessPanel.vue'
import AccountsAccessPanel from './AccountsAccessPanel.vue'
import RoleAccessPanel from './RoleAccessPanel.vue'
import PersonAccessPanel from './PersonAccessPanel.vue'
import AccessAuditPanel from './AccessAuditPanel.vue'
import type { PersonChoice } from './AccessPersonPicker.vue'

const tabs = [
  { id: 'accounts', get label() { return tr('Accounts') }, grants: ['users.view', 'users.invite'] },
  { id: 'roles', get label() { return tr('Roles \x26 permissions') }, grants: ['roles.view'] },
  { id: 'people', get label() { return tr('People \x26 access') }, grants: ['roles.view'] },
  { id: 'groups', get label() { return tr('Group access') }, grants: ['roles.view'] },
  { id: 'ministries', get label() { return tr('Ministry access') }, grants: ['roles.view'] },
  { id: 'audit', get label() { return tr('Access audit') }, grants: ['audit.view'] },
] as const
type Tab = (typeof tabs)[number]['id']
const selected = ref<Tab>('accounts')
const person = ref<PersonChoice>()
const route = useRoute()
const available = computed(() => tabs.filter(choice => (!["groups", "ministries"].includes(choice.id) || accessIdentity.value?.superadmin) && choice.grants.some(grant => hasPermission(grant, 'global'))))
const tab = computed(() => available.value.find(choice => choice.id === selected.value)?.id ?? available.value[0]?.id)

watch(() => route.query.ministryType, value => {
  if (typeof value === 'string') selected.value = 'ministries'
}, { immediate: true })
watch(() => route.query.person, value => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return
  const id = Number(value)
  if (Number.isSafeInteger(id) && id > 0) selectPerson({ id })
}, { immediate: true })

function switchTab(next: Tab) {
  if (next !== 'people') person.value = undefined
  selected.value = next
}
function selectPerson(value: PersonChoice) {
  person.value = value
  selected.value = 'people'
}
</script>
<template>
  <div class="app-page">
    <div class="app-page-header">
      <div class="min-w-0"><p class="app-settings-label">{{ tr('Settings') }}</p><h1>{{ tr('Users \x26 Access') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ tr('Invite users and manage what each person can see and do.') }}</p></div>
    </div>
    <main class="app-page-section max-w-6xl space-y-4 pb-8">
      <nav v-if="available.length" :aria-label="tr('User management sections')" class="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5">
        <button v-for="choice in available" :key="choice.id" type="button" :aria-current="tab === choice.id ? 'page' : undefined"
          class="min-h-11 rounded-lg px-3 py-2 text-sm font-semibold"
          :class="tab === choice.id ? 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200' : 'text-slate-700 hover:bg-slate-100'" @click="switchTab(choice.id)">{{ choice.label }}</button>
      </nav>
      <AccountsAccessPanel v-if="tab === 'accounts'" @person="selectPerson" />
      <RoleAccessPanel v-else-if="tab === 'roles'" />
      <PersonAccessPanel v-else-if="tab === 'people'" :initial-person="person" />
      <GroupAccessPanel v-else-if="tab === 'groups'" />
      <MinistryRolesPanel v-else-if="tab === 'ministries'" :initial-type="String(route.query.ministryType || '')" />
      <AccessAuditPanel v-else-if="tab === 'audit'" />
      <p v-else class="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{{ tr('Your account does not have access-management permissions.') }}</p>
    </main>
  </div>
</template>
