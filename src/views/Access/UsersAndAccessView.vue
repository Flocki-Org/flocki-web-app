<script setup lang="ts">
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
  { id: 'accounts', label: 'Accounts', grants: ['users.view', 'users.invite'] },
  { id: 'roles', label: 'Roles & permissions', grants: ['roles.view'] },
  { id: 'people', label: 'People & access', grants: ['roles.view'] },
  { id: 'groups', label: 'Group access', grants: ['roles.view'] },
  { id: 'ministries', label: 'Ministry access', grants: ['roles.view'] },
  { id: 'audit', label: 'Access audit', grants: ['audit.view'] },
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
      <div class="min-w-0"><p class="text-xs font-semibold uppercase tracking-widest text-indigo-700">Settings</p><h1 class="mt-1">Users &amp; Access</h1></div>
    </div>
    <main class="app-page-section mx-auto max-w-6xl space-y-4 pb-8">
      <div class="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 px-4 py-4 sm:px-6">
        <div class="min-w-0">
          <p class="font-semibold text-slate-900">Give people the access they need</p>
          <p class="mt-1 text-sm text-slate-700">Invite new accounts to sign in, then use roles to control what they can see and do.</p>
        </div>
      </div>
      <nav v-if="available.length" aria-label="User management sections" class="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5">
        <button v-for="choice in available" :key="choice.id" type="button" :aria-current="tab === choice.id ? 'page' : undefined"
          class="rounded-lg px-3 py-2 text-sm font-semibold"
          :class="tab === choice.id ? 'bg-indigo-100 text-indigo-900' : 'text-slate-700 hover:bg-slate-100'" @click="switchTab(choice.id)">{{ choice.label }}</button>
      </nav>
      <AccountsAccessPanel v-if="tab === 'accounts'" @person="selectPerson" />
      <RoleAccessPanel v-else-if="tab === 'roles'" />
      <PersonAccessPanel v-else-if="tab === 'people'" :initial-person="person" />
      <GroupAccessPanel v-else-if="tab === 'groups'" />
      <MinistryRolesPanel v-else-if="tab === 'ministries'" :initial-type="String(route.query.ministryType || '')" />
      <AccessAuditPanel v-else-if="tab === 'audit'" />
      <p v-else class="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Your account does not have access-management permissions.</p>
    </main>
  </div>
</template>
