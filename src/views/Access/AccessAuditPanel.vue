<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { onMounted, ref } from 'vue'
import { accessApi, accessError, type AccessAudit } from '@/api/access'

const entries = ref<AccessAudit[]>([])
const loading = ref(true)
const error = ref('')
const descriptions: Record<string, string> = {
  role_created: 'Role created',
  role_updated: 'Role updated',
  role_deleted: 'Role deleted',
  roles_updated: 'Person’s roles updated',
  assign_roles: 'Person’s roles updated',
  bootstrap_superadmin: 'Initial Superadmin assigned',
  account_enabled: 'Account reactivated',
  account_disabled: 'Account disabled',
  invite_cancelled: 'Invitation cancelled',
  invite_created: 'Invitation link created',
  invite_accepted: 'Invitation accepted',
  reset_created: 'Password reset link created',
  reset_accepted: 'Password reset completed',
  sessions_revoked: 'Signed-in sessions revoked',
}
const entity: Record<string, string> = {
  access_account: 'Account',
  access_invite: 'Invitation',
  access_role: 'Role',
  person_roles: 'Person',
  person_access: 'Person',
}
function actionName(entry: AccessAudit) {
  if (entry.entityType === 'access_role') {
    const roleAction: Record<string, string> = { create: 'Role created', update: 'Role updated', delete: 'Role deleted' }
    if (roleAction[entry.action]) return roleAction[entry.action]
  }
  return descriptions[entry.action] ?? entry.action.replace(/_/g, ' ').replace(/^./, char => char.toUpperCase())
}
function formatted(time: string) {
  const value = new Date(time.includes('Z') || /[+-]\d{2}:\d{2}$/.test(time) ? time : time + 'Z')
  return Number.isNaN(value.getTime()) ? time : value.toLocaleString(formatLocale.value, { dateStyle: 'medium', timeStyle: 'short' })
}
async function load() {
  loading.value = true
  error.value = ''
  try { entries.value = await accessApi.audit() }
  catch (err) { error.value = accessError(err, 'Could not load access changes.') }
  finally { loading.value = false }
}
onMounted(load)
</script>
<template>
  <section class="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" :aria-label="tr('Access audit')">
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div><h2 class="text-xl font-bold text-slate-950">{{ tr('Access audit') }}</h2>
        <p class="mt-1 text-sm text-slate-600">{{ tr('The latest account, invitation and role changes. This doesn’t record who viewed a service plan.') }}</p></div>
      <button type="button" class="app-link-btn" :disabled="loading" @click="load">{{ tr('Refresh') }}</button>
    </header>
    <p v-if="loading" class="mt-4 text-sm text-slate-600" role="status">{{ tr('Loading access changes…') }}</p>
    <p v-else-if="error" class="mt-4 text-sm text-red-700" role="alert">{{ error }}</p>
    <p v-else-if="!entries.length" class="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{{ tr('No access changes have been recorded yet.') }}</p>
    <ul v-else class="mt-4 divide-y divide-slate-100">
      <li v-for="entry in entries" :key="entry.id" class="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
        <div><p class="font-semibold text-slate-900">{{ actionName(entry) }}</p>
          <p class="text-xs text-slate-600">{{ entity[entry.entityType] ?? tr('Record') }} #{{ entry.entityId }}<template v-if="entry.actorUserId != null"> {{ tr('· Account #') }}{{ entry.actorUserId }}</template></p></div>
        <time class="text-xs text-slate-600" :datetime="entry.createdAt">{{ formatted(entry.createdAt) }}</time>
      </li>
    </ul>
  </section>
</template>
