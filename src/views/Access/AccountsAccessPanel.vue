<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, nextTick, onMounted, ref } from 'vue'
import { hasPermission } from '@/accessSession'
import { accessApi, accessError, accountName, accountStatus, buildAccessLink, superadmin, type Account, type LinkResult, type Role } from '@/api/access'
import { currentTenant } from '@/tenantBootstrap'
import { tenantBrowserOrigin } from '@/tenantHost'
import AccessPersonPicker, { type PersonChoice } from './AccessPersonPicker.vue'

const emit = defineEmits<{ person: [person: PersonChoice] }>()
const accounts = ref<Account[]>([])
const loading = ref(true)
const busy = ref(false)
const pageError = ref('')
const error = ref('')
const notice = ref('')
const shown = ref(false)
const who = ref<PersonChoice>()
const email = ref('')
const firstName = ref('')
const lastName = ref('')
const inviteMode = ref<'person' | 'account'>('person')
const roleAccount = ref<Account>()
const rolesPanel = ref<HTMLElement>()
const availableRoles = ref<Role[]>([])
const roleIds = ref<number[]>([])
const roleLoading = ref(false)
const roleError = ref('')
const hasRolePayload = ref(false)
let roleRequest = 0
const filter = ref('')
const link = ref('')
const linkVisible = ref(false)
const linkLabel = ref('Invitation link')
const expiresAt = ref('')
const linkInput = ref<HTMLInputElement>()
const linkPanel = ref<HTMLElement>()
type Action = 'disable' | 'enable' | 'revoke' | 'cancel' | 'reset' | 'rotate' | 'archive'
const confirmation = ref<{ action: Action; account: Account }>()
const excluded = computed(() => accounts.value.flatMap(a => a.personId === null || (!a.pendingInvite && a.setupRequired === true) ? [] : [a.personId]))
const canView = computed(() => hasPermission('users.view', 'global'))
const canInvite = computed(() => hasPermission('users.invite', 'global'))
const canEdit = computed(() => hasPermission('users.edit', 'global'))
const canArchive = computed(() => hasPermission('users.delete', 'global'))
const canRevoke = computed(() => hasPermission('users.revoke_sessions', 'global'))
const canSeeRoles = computed(() => hasPermission('roles.view', 'global'))
const canAssignRoles = computed(() => hasPermission('roles.assign', 'global'))
const inviteReady = computed(() => !!email.value.trim() &&
  (inviteMode.value === 'person' ? !!who.value : !!(firstName.value.trim() && lastName.value.trim())))
const visibleAccounts = computed(() => {
  const text = filter.value.trim().toLowerCase()
  return text ? accounts.value.filter(account => [accountName(account), account.email, accountStatus(account)].some(v => v.toLowerCase().includes(text))) : accounts.value
})
const textFor: Record<Action, { title: string; description: string; success?: string }> = {
  archive: { title: 'Archive account access', description: 'This ends sign-in access and outstanding links, while preserving the Person record and service history.', success: 'Account access archived.' },
  disable: { title: 'Disable account', description: 'This prevents sign-in and ends their active sessions. Their Person record and roles stay in Flocki.', success: 'Account disabled.' },
  enable: { title: 'Reactivate account', description: 'This enables sign-in again using the account’s assigned roles.', success: 'Account reactivated.' },
  revoke: { title: 'Revoke sessions', description: 'This signs the person out on all devices. It does not delete their account or change their roles.', success: 'Sessions revoked.' },
  cancel: { title: 'Cancel invite', description: 'The current invitation link will stop working.', success: 'Invitation cancelled.' },
  reset: { title: 'Create password reset link', description: 'This generates a private, single-use link you can send directly to the account holder.' },
  rotate: { title: 'Replace invite link', description: 'You’ll receive a new copyable link. The previous link will stop working.' },
}
const actionText = computed(() => confirmation.value ? textFor[confirmation.value.action] : undefined)
const count = (status: string) => accounts.value.filter(a => accountStatus(a) === status).length
const formatDate = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(formatLocale.value, { dateStyle: 'medium', timeStyle: 'short' })
}

async function load(clear = true) {
  if (!canView.value) { loading.value = false; return }
  loading.value = clear
  pageError.value = ''
  try {
    accounts.value = await accessApi.accounts()
  } catch (err) {
    pageError.value = accessError(err, 'Could not load user accounts.')
  } finally {
    loading.value = false
  }
}
onMounted(load)

function dismissLink() {
  link.value = ''
  linkVisible.value = false
  expiresAt.value = ''
}
function start(mode: 'person' | 'account', account?: Account) {
  if (!canInvite.value) return
  error.value = ''
  notice.value = ''
  confirmation.value = undefined
  dismissLink()
  closeRoles()
  inviteMode.value = mode
  who.value = undefined
  email.value = account?.email ?? ''
  firstName.value = account?.firstName ?? ''
  lastName.value = account?.lastName ?? ''
  shown.value = true
}
function choose(person: PersonChoice) {
  who.value = person
  email.value = person.email ?? ''
}
function showLink(result: LinkResult, reset = false) {
  const base = new URL(import.meta.env.BASE_URL, tenantBrowserOrigin(currentTenant()?.slug))
  linkVisible.value = false
  link.value = result.url || buildAccessLink(result.token, base.toString(), reset)
  linkLabel.value = reset ? 'Password reset link' : 'Invitation link'
  expiresAt.value = formatDate(result.expiresAt)
  shown.value = false
  void nextTick(() => linkPanel.value?.scrollIntoView({ block: 'nearest' }))
}
async function copyLink() {
  try {
    await navigator.clipboard.writeText(link.value)
    notice.value = tr('Link copied.')
  } catch {
    linkVisible.value = true
    await nextTick()
    linkInput.value?.select()
    notice.value = tr('The link is selected. Copy it to your clipboard.')
  }
}
async function invite() {
  if (!canInvite.value || busy.value || !inviteReady.value) return
  error.value = ''
  notice.value = ''
  busy.value = true
  try {
    const address = email.value.trim()
    if (inviteMode.value === 'person' && !who.value) return
    const result = inviteMode.value === 'person' && who.value
      ? await accessApi.invite(who.value.id, address)
      : await accessApi.inviteStandalone(address, firstName.value.trim(), lastName.value.trim())
    showLink(result)
    await load(false)
  } catch (err) {
    error.value = accessError(err, 'Could not create an invitation link.')
  } finally {
    busy.value = false
  }
}
function ask(action: Action, account: Account) {
  closeRoles()
  shown.value = false
  dismissLink()
  notice.value = ''
  error.value = ''
  confirmation.value = { action, account }
}
async function applyAction() {
  if (!confirmation.value || busy.value) return
  const { action, account } = confirmation.value
  const pending = account.pendingInvite?.id
  busy.value = true
  error.value = ''
  try {
    if (action === 'rotate' && pending != null) showLink(await accessApi.resend(pending))
    if (action === 'cancel' && pending != null) await accessApi.cancel(pending)
    if (action === 'reset') showLink(await accessApi.reset(account.id), true)
    if (action === 'archive') await accessApi.archive(account.id)
    if (action === 'revoke') await accessApi.revoke(account.id)
    if (action === 'enable' || action === 'disable') await accessApi.setEnabled(account.id, action === 'enable')
    notice.value = textFor[action].success ?? ''
    confirmation.value = undefined
    await load(false)
  } catch (err) {
    error.value = accessError(err, 'Could not update this account.')
  } finally {
    busy.value = false
  }
}
function closeRoles() {
  roleRequest++
  roleAccount.value = undefined
  roleError.value = ''
  hasRolePayload.value = false
  roleLoading.value = false
}
async function manageRoles(account: Account) {
  if (account.personId != null) {
    emit('person', { id: account.personId, firstName: account.firstName, lastName: account.lastName, email: account.email })
    return
  }
  shown.value = false
  confirmation.value = undefined
  dismissLink()
  notice.value = ''
  error.value = ''
  roleAccount.value = account
  void nextTick(() => {
    rolesPanel.value?.scrollIntoView({ block: 'nearest' })
    rolesPanel.value?.querySelector('h3')?.focus({ preventScroll: true })
  })
  roleLoading.value = true
  roleError.value = ''
  hasRolePayload.value = false
  const request = ++roleRequest
  try {
    const [current, roles] = await Promise.all([accessApi.accountRoles(account.id), accessApi.roles()])
    if (request !== roleRequest) return
    roleIds.value = current.roleIds
    // Include a formerly suitable role so an administrator can unassign it.
    availableRoles.value = roles.filter(role => !role.grants.some(g => ['ministry', 'led_group'].includes(g.scope)) && !superadmin(role) &&
      (current.roleIds.includes(role.id) || role.grants.some(grant => grant.scope === 'global')))
    hasRolePayload.value = true
  } catch (err) {
    if (request === roleRequest) roleError.value = accessError(err, 'Could not load account roles.')
  } finally {
    if (request === roleRequest) roleLoading.value = false
  }
}
async function saveRoles() {
  if (!roleAccount.value || !hasRolePayload.value || !canAssignRoles.value || busy.value) return
  busy.value = true
  roleError.value = ''
  try {
    const saved = await accessApi.saveAccountRoles(roleAccount.value.id, roleIds.value)
    roleIds.value = saved.roleIds
    closeRoles()
    notice.value = tr('Account roles saved.')
  } catch (err) {
    roleError.value = accessError(err, 'Could not save account roles.')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="space-y-4" :aria-label="tr('User accounts')">
    <div v-if="canView" class="grid grid-cols-3 gap-2 sm:gap-3">
      <div v-for="status in ['Active', 'Invited', 'Disabled']" :key="status" class="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
        <p class="text-xs font-medium text-slate-600 sm:text-sm">{{ status }}</p>
        <p class="mt-1 text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">{{ count(status) }}</p>
      </div>
    </div>
    <div class="app-panel app-panel-pad py-5">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div><h2 class="text-lg font-semibold text-ink">{{ tr('User accounts') }}</h2>
          <p class="mt-1 text-sm text-slate-600">{{ tr('Create a sign-in with or without a record in People.') }}</p></div>
        <div v-if="canInvite" class="flex flex-wrap gap-2">
          <button type="button" :disabled="busy" class="app-action-secondary max-w-full whitespace-normal" @click="start('person')">{{ tr('Invite from People') }}</button>
          <button type="button" :disabled="busy" class="app-action-primary max-w-full whitespace-normal" @click="start('account')">{{ tr('Invite without a People record') }}</button>
        </div>
      </header>

      <form v-if="shown" class="mt-4 space-y-3 rounded-xl border border-sky-100 bg-sky-50/40 p-4" @submit.prevent="invite">
        <div>
          <h3 class="font-semibold text-slate-900">{{ inviteMode === 'account' ? tr('Invite a standalone account') : tr('Invite someone from People') }}</h3>
          <p v-if="inviteMode === 'account'" class="mt-1 text-sm text-slate-600">{{ tr('This creates a login, not a directory entry. You can assign roles from the Accounts list.') }}</p>
        </div>
        <div v-if="inviteMode === 'account'" class="grid gap-3 sm:grid-cols-2">
          <label class="block text-sm font-semibold text-slate-800">{{ tr('First name') }}<input v-model="firstName" autocomplete="given-name" required maxlength="80" class="app-field mt-1.5" :disabled="busy"></label>
          <label class="block text-sm font-semibold text-slate-800">{{ tr('Last name') }}<input v-model="lastName" autocomplete="family-name" required maxlength="80" class="app-field mt-1.5" :disabled="busy"></label>
        </div>
        <AccessPersonPicker v-else-if="!who" :excluded="excluded" @select="choose" />
        <div v-else class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
            <span class="font-medium text-slate-900">{{ who.preferredName || who.firstName }} {{ who.lastName }}</span>
            <button type="button" class="text-sm font-semibold text-sky-700" :disabled="busy" @click="who = undefined">{{ tr('Choose someone else') }}</button>
          </div>
        </div>
        <label v-if="inviteMode === 'account' || who" class="block text-sm font-semibold text-slate-800">{{ tr('Sign-in email') }}<input v-model="email" type="email" autocomplete="email" required maxlength="254" class="app-field mt-1.5" :disabled="busy"></label>
        <p class="text-sm text-slate-600">{{ tr('Flocki won’t send email. Copy the private link and send it directly to the person.') }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="submit" :disabled="!inviteReady || busy" class="app-action-primary max-w-full whitespace-normal">{{ busy ? tr('Creating…') : tr('Create invite link') }}</button>
          <button type="button" :disabled="busy" class="app-link-btn" @click="shown = false; error = ''">{{ tr('Cancel') }}</button>
        </div>
      </form>
      <form v-if="roleAccount" ref="rolesPanel" class="mt-4 space-y-3 rounded-xl border border-sky-100 bg-sky-50/40 p-4" @submit.prevent="saveRoles">
        <div>
          <h3 tabindex="-1" class="font-semibold text-slate-900">{{ tr('Roles for') }} {{ accountName(roleAccount) }}</h3>
          <p class="mt-1 text-sm text-slate-600">{{ tr('This account has no People record. Only church-wide permissions apply; assignments and team membership need a linked person.') }}</p>
        </div>
        <p v-if="roleLoading" class="text-sm text-slate-600" role="status">{{ tr('Loading roles…') }}</p>
        <p v-if="roleError" class="text-sm text-red-700" role="alert">{{ roleError }}</p>
        <fieldset v-if="hasRolePayload" class="grid gap-2 sm:grid-cols-2" :disabled="busy || !canAssignRoles">
          <legend class="sr-only">{{ tr('Church-wide roles') }}</legend>
          <label v-for="role in availableRoles" :key="role.id" class="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
            <input v-model="roleIds" type="checkbox" :value="role.id" class="mt-0.5">
            <span><span class="block font-semibold text-slate-900">{{ role.name }}</span><span v-if="role.description" class="mt-0.5 block text-xs text-slate-600">{{ role.description }}</span></span>
          </label>
          <p v-if="!availableRoles.length" class="text-sm text-slate-600">{{ tr('No roles with church-wide permissions are available.') }}</p>
        </fieldset>
        <div class="flex flex-wrap gap-2">
          <button v-if="hasRolePayload && canAssignRoles" type="submit" :disabled="busy" class="app-action-primary max-w-full whitespace-normal">{{ busy ? tr('Saving…') : tr('Save roles') }}</button>
          <button type="button" :disabled="busy" class="app-link-btn" @click="closeRoles">{{ tr('Close') }}</button>
        </div>
      </form>
      <div v-if="confirmation && actionText" class="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 class="font-semibold text-slate-900">{{ actionText.title }}: {{ accountName(confirmation.account) }}</h3>
        <p class="text-sm text-slate-700">{{ actionText.description }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" :disabled="busy" class="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" @click="applyAction">{{ busy ? tr('Working…') : actionText.title }}</button>
          <button type="button" :disabled="busy" class="app-link-btn" @click="confirmation = undefined; error = ''">{{ tr('Cancel') }}</button>
        </div>
      </div>
      <p v-if="error" class="mt-3 text-sm text-red-700" role="alert">{{ error }}</p>
      <div v-if="link" ref="linkPanel" class="mt-4 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div class="flex flex-wrap items-start justify-between gap-2"><h3 class="font-semibold text-emerald-950">{{ linkLabel }} {{ tr('ready') }}</h3><button type="button" class="text-sm font-semibold text-emerald-900 hover:underline" @click="dismissLink">{{ tr('Hide link') }}</button></div>
        <p class="text-sm text-emerald-900">{{ tr('Single-use and private.') }}<template v-if="expiresAt"> {{ tr('Expires') }} {{ expiresAt }}.</template> {{ tr('Copy it before leaving this screen.') }}</p>
        <div class="flex flex-wrap gap-2">
          <input v-if="linkVisible" ref="linkInput" :value="link" :aria-label="linkLabel" readonly class="app-field min-w-0 flex-1 font-mono text-xs" @focus="linkInput?.select()">
          <span v-else class="flex min-w-0 flex-1 items-center rounded-md border border-emerald-200 bg-white px-3 text-xs text-slate-600">{{ tr('Link hidden for privacy') }}</span>
          <button type="button" class="app-link-btn" @click="linkVisible = !linkVisible">{{ linkVisible ? tr('Mask link') : tr('Show link') }}</button>
          <button type="button" class="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-900" @click="copyLink">{{ tr('Copy link') }}</button>
        </div>
      </div>
      <p v-if="notice" class="mt-3 text-sm text-emerald-800" role="status">{{ notice }}</p>

      <p v-if="loading" class="py-7 text-sm text-slate-600" role="status">{{ tr('Loading accounts…') }}</p>
      <div v-else-if="pageError" class="mt-4 rounded-lg border border-red-100 bg-red-50 p-3">
        <p class="text-sm text-red-800" role="alert">{{ pageError }}</p>
        <button type="button" class="app-link-btn mt-2" @click="load()">{{ tr('Try again') }}</button>
      </div>
      <template v-else-if="canView">
        <label class="mt-5 block text-sm font-semibold text-slate-800">{{ tr('Find an account') }}<input v-model="filter" type="search" class="app-field mt-1.5" :placeholder="tr('Search by name, email or status')"></label>
        <ul v-if="visibleAccounts.length" class="mt-3 divide-y divide-slate-100">
          <li v-for="account in visibleAccounts" :key="account.id" class="flex flex-wrap items-center justify-between gap-2 py-3">
            <div class="min-w-0">
              <p class="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                <span class="break-words">{{ accountName(account) }}</span>
                <span v-if="account.personId == null" class="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">{{ tr('Standalone') }}</span>
                <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="accountStatus(account) === 'Active' ? 'bg-emerald-50 text-emerald-800' : account.pendingInvite ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'">{{ tr(accountStatus(account)) }}</span>
              </p>
              <p class="mt-0.5 break-all text-sm text-slate-600">{{ account.email }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold">
              <button v-if="canSeeRoles" type="button" class="text-sky-700 hover:underline" :aria-label="tr('Manage roles for ') + accountName(account)" :disabled="busy" @click="manageRoles(account)">{{ tr('Manage roles') }}</button>
              <template v-if="account.pendingInvite && canInvite">
                <button type="button" class="text-sky-700 hover:underline" :disabled="busy" @click="ask('rotate', account)">{{ tr('Replace invite link') }}</button>
                <button type="button" class="text-red-700 hover:underline" :disabled="busy" @click="ask('cancel', account)">{{ tr('Cancel invite') }}</button>
              </template>
              <template v-else-if="!account.pendingInvite">
                <button v-if="account.enabled && canInvite" type="button" class="text-sky-700 hover:underline" :disabled="busy" @click="ask('reset', account)">{{ tr('Reset link') }}</button>
                <button v-if="account.enabled && canRevoke" type="button" class="text-slate-700 hover:underline" :disabled="busy" @click="ask('revoke', account)">{{ tr('Revoke sessions') }}</button>
                <button v-if="canInvite && account.setupRequired === true" type="button" class="text-sky-700 hover:underline"
                  :disabled="busy" @click="account.personId == null ? start('account', account) : (start('person'), choose({ id: account.personId, firstName: account.firstName, lastName: account.lastName, email: account.email }))">{{ tr('Create new invite') }}</button>
                <button v-if="canArchive && account.enabled" type="button" class="text-red-700 hover:underline" :disabled="busy" @click="ask('archive', account)">{{ tr('Archive access') }}</button>
                <button v-if="canEdit && account.setupRequired !== true" type="button" :class="account.enabled ? 'text-red-700' : 'text-sky-700'" class="hover:underline" :disabled="busy" @click="ask(account.enabled ? 'disable' : 'enable', account)">{{ account.enabled ? tr('Disable') : tr('Reactivate') }}</button>
              </template>
            </div>
          </li>
        </ul>
        <p v-else role="status" class="app-empty-state mt-4">{{ filter.trim() ? tr('No matching accounts.') : tr('No user accounts yet.') }}</p>
      </template>
    </div>
  </section>
</template>
