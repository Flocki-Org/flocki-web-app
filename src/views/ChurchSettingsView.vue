<script setup lang="ts">
import { tr } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import { setChurchLanguage, setLanguage } from '@/i18n'
import { accessIdentity } from '@/accessSession'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import { addressProblem, emptyAddress } from '@/addressForm'
import AddressEntry, { type AddressDraft } from '@/components/AddressEntry.vue'
import { churchLogo, refreshChurchLogo } from '@/churchLogo'

type Church = {
  defaultLocale?: string
  id: number
  name: string
  description: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: AddressDraft | null
  logoImage: { id: number } | null
}
function fields(c: Church) {
  return {
    defaultLocale: c.defaultLocale || 'en',
    name: c.name,
    description: c.description || '',
    email: c.email || '',
    phone: c.phone || '',
    website: c.website || '',
  }
}
function location(c: Church): AddressDraft {
  return { ...emptyAddress(), ...c.address, type: 'church' }
}
const church = ref<Church>()
const form = ref<ReturnType<typeof fields>>()
const address = ref<AddressDraft>()
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const saved = ref(false)
const logo = ref<File>()
const preview = ref('')
const broken = ref(false)
const editorKey = ref(0)
let uploadedId: number | undefined
const editable = computed(() => hasPermission('church.edit'))
const uploadAllowed = computed(() => editable.value && hasPermission('media.create'))
const addressAllowed = computed(
  () => editable.value && hasPermission('addresses.view') && hasPermission('addresses.create'),
)
const addressChanged = computed(
  () => church.value && JSON.stringify(address.value) !== JSON.stringify(location(church.value)),
)
const dirty = computed(
  () =>
    !!church.value &&
    (!!logo.value ||
      addressChanged.value ||
      JSON.stringify(form.value) !== JSON.stringify(fields(church.value))),
)
const formattedAddress = computed(() => {
  const a = church.value?.address
  return a
    ? [
        a.building,
        a.unit,
        [a.streetNumber, a.street].filter(Boolean).join(' '),
        a.suburb,
        a.city,
        a.province,
        a.postalCode,
        a.country,
      ]
        .filter(Boolean)
        .join(', ')
    : 'No address set'
})

function clearLogo() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  logo.value = undefined
  uploadedId = undefined
  broken.value = false
}
function reset() {
  clearLogo()
  form.value = fields(church.value)
  address.value = location(church.value)
  editorKey.value++
  error.value = ''
  saved.value = false
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    church.value = (await axios.get<Church>('/church')).data
    reset()
  } catch {
    error.value = tr('Could not load church details. Check your access and try again.')
  } finally {
    loading.value = false
  }
}
function selectLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  error.value = ''
  saved.value = false
  clearLogo()
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) {
    error.value = tr('Choose a PNG, JPEG or WebP logo up to 6 MB.')
    return
  }
  logo.value = file
  preview.value = URL.createObjectURL(file)
}
function imageFailed() {
  if (preview.value) {
    clearLogo()
    error.value = tr('This image could not be displayed. Choose a different file.')
  } else broken.value = true
}
async function save() {
  if (!dirty.value || !editable.value || saving.value) return
  error.value = ''
  saved.value = false
  const f = form.value
  if (!f.name.trim()) {
    error.value = tr('Enter a church name.')
    return
  }
  if (f.website.trim() && !/^https?:\/\//i.test(f.website.trim())) {
    error.value = tr('Use a website URL starting with https:// or http://.')
    return
  }
  if (addressChanged.value) {
    error.value = addressProblem(address.value)
    if (error.value) return
  }
  saving.value = true
  try {
    const payload = {
      ...(f.defaultLocale !== (church.value?.defaultLocale || 'en') ? { defaultLocale: f.defaultLocale } : {}),
      name: f.name.trim(),
      description: f.description.trim() || null,
      email: f.email.trim() || null,
      phone: f.phone.trim() || null,
      website: f.website.trim() || null,
      addressId: undefined as number | undefined,
      logoImageId: undefined as number | undefined,
    }
    if (addressChanged.value && addressAllowed.value) {
      // A previous address can also belong to an event or household. Link a new or matching one.
      const { data } = await axios.post(
        '/addresses',
        {
          ...address.value,
          id: undefined,
          type: 'church',
          streetNumber: address.value.streetNumber ?? '',
          street: address.value.street ?? '',
          suburb: address.value.suburb ?? '',
          city: address.value.city ?? '',
          province: address.value.province ?? '',
        },
        {
          validateStatus: (status) => status === 201 || status === 409,
        },
      )
      if (!data?.id) throw Error()
      payload.addressId = data.id
    }
    if (logo.value && uploadAllowed.value) {
      if (!uploadedId) {
        const body = new FormData()
        body.append('file', logo.value)
        uploadedId = (await axios.post('/image', body)).data.id
        if (!uploadedId) throw Error()
      }
      payload.logoImageId = uploadedId
    }
    const { data } = await axios.put<Church>('/church', payload)
    church.value = data
    setChurchLanguage(data.defaultLocale)
    if (!accessIdentity.value?.uiLocale) await setLanguage(data.defaultLocale)
    document.title = 'Flocki - ' + data.name
    if (payload.logoImageId) refreshChurchLogo(payload.logoImageId)
    reset()
    saved.value = true
  } catch (e) {
    const detail = (e as { response?: { data?: { detail?: string | { loc: string[]; msg: string }[] } } })
      .response?.data?.detail
    error.value = Array.isArray(detail)
      ? detail.map((x) => x.loc.slice(1).join(' ') + ' – ' + x.msg).join('. ')
      : detail || tr('Could not save church details. Your edits are still here. Please retry.')
  } finally {
    saving.value = false
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) event.preventDefault()
}
onBeforeRouteLeave(() => !dirty.value || confirm(tr('Leave without saving the church details?')))
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void load()
})
onUnmounted(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  clearLogo()
})
</script>

<template>
  <main class="app-page">
    <header class="app-page-header">
      <div>
        <p class="app-settings-label">{{ tr('Settings') }}</p>
        <h1>{{ tr('Church details') }}</h1>
        <p class="mt-1 text-sm text-slate-600">
          {{ tr('Manage contact details, location and the logo shown in Flocki.') }}
        </p>
      </div>
    </header>
    <div class="app-page-section max-w-5xl">
      <p v-if="loading" role="status">{{ tr('Loading church details…') }}</p>
      <div v-else-if="!church" class="app-panel app-panel-pad py-5" role="alert">
        {{ error }} <button class="app-link-btn" @click="load">{{ tr('Retry') }}</button>
      </div>
      <form v-else @submit.prevent="save">
        <p v-if="!editable" class="mb-4 text-sm text-slate-600">
          {{ tr('You have read-only access to church details.') }}
        </p>
        <fieldset
          :disabled="saving || !editable"
          class="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1fr)_17rem]"
        >
          <div class="space-y-5 min-w-0">
            <section class="app-panel app-panel-pad py-5 space-y-4">
              <h2 class="app-settings-section">{{ tr('Church profile') }}</h2>
              <div><p class="app-label mb-1">{{ tr('Default language') }}</p><LanguageChoice v-model="form.defaultLocale" /></div>
              <label class="block"
                ><span class="app-label">{{ tr('Church name') }}</span
                ><input
                  v-model="form.name"
                  name="name"
                  autocomplete="organization"
                  class="app-field"
                  required
              /></label>
              <label class="block"
                ><span class="app-label">{{ tr('Description') }}</span
                ><textarea
                  v-model="form.description"
                  name="description"
                  rows="4"
                  class="app-field"
                  :placeholder="tr('A short introduction to your church')"
                ></textarea>
              </label>
              <div class="grid gap-4 sm:grid-cols-2">
                <label
                  ><span class="app-label">{{ tr('Email') }}</span
                  ><input
                    v-model="form.email"
                    name="email"
                    type="email"
                    autocomplete="email"
                    class="app-field"
                /></label>
                <label
                  ><span class="app-label">{{ tr('Phone') }}</span
                  ><input v-model="form.phone" name="phone" type="tel" autocomplete="tel" class="app-field"
                /></label>
              </div>
              <label class="block"
                ><span class="app-label">{{ tr('Website URL') }}</span
                ><input
                  v-model="form.website"
                  name="website"
                  type="url"
                  class="app-field"
                  placeholder="https://example.org"
              /></label>
            </section>
            <section class="app-panel app-panel-pad py-5 space-y-3">
              <h2 class="app-settings-section">{{ tr('Church location') }}</h2>
              <AddressEntry v-if="addressAllowed" :key="editorKey" v-model="address" />
              <p v-else class="text-sm text-slate-600">{{ formattedAddress }}</p>
            </section>
          </div>
          <section class="app-panel app-panel-pad py-5 space-y-4">
            <h2 class="app-settings-section">{{ tr('Church logo') }}</h2>
            <div class="grid h-40 place-items-center rounded-lg border border-slate-200 bg-white">
              <img
                v-if="preview || (church.logoImage && !broken)"
                :key="preview || churchLogo"
                :src="preview || churchLogo"
                class="h-36 w-full object-contain"
                :alt="tr('Church logo')"
                @error="imageFailed"
              />
              <span v-else class="text-sm text-slate-500">{{
                broken ? tr('Logo unavailable') : tr('No logo set')
              }}</span>
            </div>
            <p class="text-sm text-slate-600">
              {{ tr('This logo is public and appears on the sign-in screen and sidebar.') }}
            </p>
            <template v-if="uploadAllowed">
              <label class="block"
                ><span class="app-label">{{ church.logoImage ? tr('Replace logo') : tr('Upload logo') }}</span>
                <input
                  class="block w-full text-sm file:mr-2 file:rounded-md file:bg-sky-50 file:p-2 file:font-medium file:text-sky-800"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  @change="selectLogo"
              /></label>
              <p class="text-xs text-slate-500">{{ tr('PNG, JPEG or WebP up to 6 MB.') }}</p>
              <button v-if="logo" class="app-link-btn" type="button" @click="clearLogo">
                {{ tr('Undo logo change') }}
              </button>
            </template>
            <p v-else-if="editable" class="text-sm text-slate-600">
              {{ tr('Uploading a logo requires permission to create media.') }}
            </p>
          </section>
        </fieldset>
        <div class="mt-4 flex flex-wrap items-center justify-end gap-3">
          <p v-if="error" role="alert" class="mr-auto text-sm text-red-700">{{ error }}</p>
          <p v-else-if="saved && !dirty" role="status" class="mr-auto text-sm text-emerald-700">
            {{ tr('Church details saved.') }}
          </p>
          <template v-if="editable">
            <button
              type="button"
              class="app-link-btn disabled:opacity-50"
              :disabled="!dirty || saving"
              @click="reset"
            >
              {{ tr('Discard changes') }}
            </button>
            <button
              class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              type="submit"
              :disabled="!dirty || saving"
            >
              {{ saving ? tr('Saving…') : tr('Save changes') }}
            </button>
          </template>
        </div>
      </form>
    </div>
  </main>
</template>
