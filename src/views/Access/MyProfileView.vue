<script setup lang="ts">
import { tr } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import { computed, reactive, ref, watch } from 'vue'
import CustomFieldProfile from '@/components/people/CustomFieldProfile.vue'
import ProfileAvatar from '@/components/ProfileAvatar.vue'
import { accessIdentity, hasPermission, setAccessIdentity, type AccessIdentity } from '@/accessSession'
import { axios } from '@/axios'
import TelegramPersonLink from '@/components/people/TelegramPersonLink.vue'
import SlackPersonLink from '@/components/people/SlackPersonLink.vue'

const fileInput = ref<HTMLInputElement | null>(null)
const editing = reactive({ uiLocale: '', firstName: '', lastName: '', mobileNumber: '' })
const current = computed(() => accessIdentity.value?.user)
const ownPersonId = computed(() => accessIdentity.value?.person?.id ?? accessIdentity.value?.user.personId ?? null)
const canManageTelegram = computed(() => hasPermission('people.edit') || hasPermission('integrations.manage'))
const roles = computed(() => accessIdentity.value?.roles ?? [])
const hasPhoto = computed(() => Boolean(accessIdentity.value?.avatarVersion))
const updating = ref<'details' | 'photo' | null>(null)
const feedback = reactive({
  details: { message: '', error: false },
  photo: { message: '', error: false },
})
const dirty = computed(() => Boolean(current.value && (
  editing.uiLocale !== (accessIdentity.value?.uiLocale || '') || editing.firstName !== current.value.firstName || editing.lastName !== current.value.lastName ||
  editing.mobileNumber !== (current.value.mobileNumber ?? ''))))
const canSave = computed(() => dirty.value && Boolean(editing.firstName.trim() && editing.lastName.trim()) && !updating.value)

function reset() {
  editing.uiLocale = accessIdentity.value?.uiLocale || ''
  editing.firstName = current.value?.firstName ?? ''
  editing.lastName = current.value?.lastName ?? ''
  editing.mobileNumber = current.value?.mobileNumber ?? ''
}

watch(() => current.value?.id, () => {
  reset()
  feedback.details.message = ''
  feedback.photo.message = ''
}, { immediate: true })

watch(dirty, changed => {
  if (changed && !updating.value) feedback.details.message = ''
})

async function save(action: 'details' | 'photo', request: () => Promise<{ data: AccessIdentity }>, message: string) {
  if (updating.value) return
  updating.value = action
  feedback[action] = { message: '', error: false }
  const originalUser = current.value?.id
  try {
    const { data } = await request()
    if (originalUser !== current.value?.id || originalUser !== data.user.id) return
    setAccessIdentity(data)
    if (action === 'details') reset()
    feedback[action].message = message
  } catch (failure) {
    const detail = (failure as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    feedback[action] = {
      message: typeof detail === 'string' ? detail : action === 'details' && Array.isArray(detail)
        ? 'Check your name and mobile number and try again.'
        : 'Couldn’t confirm the save. Please try again.',
      error: true,
    }
  } finally {
    updating.value = null
  }
}

function saveDetails() {
  if (!canSave.value) return
  void save('details', () => axios.patch<AccessIdentity>('/auth/me/profile', {
    ...(editing.uiLocale !== (accessIdentity.value?.uiLocale || '') ? { uiLocale: editing.uiLocale || null } : {}),
    firstName: editing.firstName.trim(), lastName: editing.lastName.trim(), mobileNumber: editing.mobileNumber.trim(),
  }), 'Profile details saved.')
}

function uploadPhoto(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    feedback.photo = { message: 'Choose a photo under 5 MB.', error: true }
    return
  }
  const form = new FormData()
  form.set('file', file)
  void save('photo', () => axios.put<AccessIdentity>('/auth/me/avatar', form), 'Profile photo updated.')
}

function removePhoto() {
  void save('photo', () => axios.delete<AccessIdentity>('/auth/me/avatar'), 'Profile photo removed.')
}
</script>

<template>
  <div class="app-page">
    <main class="app-page-section mx-auto max-w-5xl">
      <header class="mb-7">
        <p class="text-xs font-semibold uppercase tracking-wide text-sky-700">{{ tr('Your account') }}</p>
        <h1 class="mt-1 text-3xl font-semibold text-slate-900">{{ tr('My Profile') }}</h1>
        <p class="mt-2 text-sm text-slate-600">{{ tr('Manage your personal details and see your access in Flocki.') }}</p>
      </header>

      <CustomFieldProfile own page-tabs :communications="Boolean(ownPersonId)" :enabled="Boolean(ownPersonId)" :key="ownPersonId">
      <div v-if="current" class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="min-w-0 space-y-5">
          <section class="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="photo-title">
            <h2 id="photo-title" class="text-base font-semibold text-slate-900">{{ tr('Profile photo') }}</h2>
            <div class="mt-4 flex flex-wrap items-center gap-4">
              <ProfileAvatar class="h-20 w-20 text-2xl" />
              <div class="flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" tabindex="-1" :aria-label="tr('Select profile photo')" @change="uploadPhoto">
                  <button type="button" class="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50" :disabled="Boolean(updating)" @click="fileInput?.click()">
                    {{ updating === 'photo' ? tr('Updating photo…') : hasPhoto ? tr('Change photo') : tr('Upload photo') }}
                  </button>
                  <button v-if="hasPhoto" type="button" class="rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50" :disabled="Boolean(updating)" @click="removePhoto">{{ tr('Remove') }}</button>
                </div>
                <p class="mt-2 text-xs text-slate-500">{{ tr('JPEG, PNG or WebP, up to 5 MB.') }}</p>
                <p class="mt-2 text-sm" aria-live="polite" :class="feedback.photo.error ? 'text-red-700' : 'text-emerald-700'">{{ tr(feedback.photo.message) }}</p>
              </div>
            </div>
          </section>

          <form class="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" @submit.prevent="saveDetails">
            <h2 class="text-base font-semibold text-slate-900">{{ tr('Personal details') }}</h2>
            <div class="mt-4"><p class="mb-1 text-sm font-medium">{{ tr('Display language') }}</p><LanguageChoice v-model="editing.uiLocale" inherit /></div>
            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <label class="block text-sm font-medium text-slate-700">{{ tr('First name') }}
                <input :disabled="updating === 'details'" v-model="editing.firstName" autocomplete="given-name" required maxlength="100" class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-sky-600">
              </label>
              <label class="block text-sm font-medium text-slate-700">{{ tr('Last name') }}
                <input :disabled="updating === 'details'" v-model="editing.lastName" autocomplete="family-name" required maxlength="100" class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-sky-600">
              </label>
              <label class="block text-sm font-medium text-slate-700 sm:col-span-2">{{ tr('Account mobile number') }} <span class="font-normal text-slate-500">{{ tr('(optional)') }}</span>
                <input :disabled="updating === 'details'" v-model="editing.mobileNumber" type="tel" autocomplete="tel" maxlength="32" class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-sky-600">
              </label>
            </div>
            <div class="mt-5 flex flex-wrap items-center gap-3">
              <button type="submit" :disabled="!canSave" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">{{ updating === 'details' ? tr('Saving…') : feedback.details.message && !feedback.details.error && !dirty ? tr('Saved') : tr('Save changes') }}</button>
              <button v-if="dirty" type="button" :disabled="Boolean(updating)" class="rounded-lg px-2 py-2 text-sm text-slate-600" @click="reset">{{ tr('Discard changes') }}</button>
              <p class="w-full text-sm sm:w-auto" aria-live="polite" :class="feedback.details.error ? 'text-red-700' : feedback.details.message ? 'text-emerald-700' : 'text-slate-500'">
                {{ tr(feedback.details.message) || (!dirty && !updating ? tr('No unsaved changes') : '') }}
              </p>
            </div>
          </form>
        </div>

        <aside class="self-start rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="access-title">
          <h2 id="access-title" class="text-base font-semibold text-slate-900">{{ tr('Account \x26 access') }}</h2>
          <dl class="mt-4 space-y-4 text-sm">
            <div>
              <dt class="font-medium text-slate-700">{{ tr('Sign-in email') }}</dt>
              <dd class="mt-1 break-all text-slate-600">{{ current.email }}</dd>
              <dd class="mt-1 text-xs text-slate-500">{{ tr('Contact your administrator to change it.') }}</dd>
            </div>
            <div class="border-t border-slate-100 pt-4">
              <dt class="font-medium text-slate-700">{{ tr('Roles') }}</dt>
              <dd v-if="roles.length" class="mt-2 flex flex-wrap gap-2">
                <span v-for="role in roles" :key="role.id" class="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800">{{ role.name }}</span>
              </dd>
              <dd v-else class="mt-1 text-slate-600">{{ tr('No roles assigned') }}</dd>
            </div>
          </dl>
        </aside>
      </div>
      <p v-else class="text-sm text-slate-500" role="status">{{ tr('Loading your profile…') }}</p>
      <template #communications>
        <div class="grid gap-5 lg:grid-cols-2">
          <SlackPersonLink v-if="ownPersonId" :person-id="Number(ownPersonId)" />
          <TelegramPersonLink
            v-if="ownPersonId"
            :person-id="Number(ownPersonId)"
            self-service
            :can-manage="canManageTelegram"
          />
        </div>
      </template>
      </CustomFieldProfile>
    </main>
  </div>
</template>
