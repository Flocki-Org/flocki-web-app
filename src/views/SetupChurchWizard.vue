<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { emptyAddress } from '@/addressForm'
import type { AddressDraft } from '@/components/AddressEntry.vue'
import {
  completeTenantSetup,
  exchangeProvisioningToken,
  uploadSetupLogo,
} from '@/api/tenantSetup'
import type { TenantBootstrap } from '@/tenantBootstrap'
import flockiLogo from '@/assets/flocki_logo.jpg'

const props = defineProps<{ tenant?: TenantBootstrap }>()

const builtinMinistries = [
  { key: 'eldership', label: 'Eldership' },
  { key: 'diaconate', label: 'Diaconate' },
  { key: 'service-leading', label: 'Service Leading' },
  { key: 'corporate-bible-reading', label: 'Corporate Bible Reading' },
  { key: 'preaching', label: 'Preaching' },
  { key: 'worship', label: 'Worship' },
  { key: 'hospitality', label: 'Hospitality' },
  { key: 'bible-study', label: 'Bible Study' },
  { key: 'ushers', label: 'Ushers' },
  { key: 'childrens-ministry', label: 'Children’s Ministry' },
  { key: 'youth', label: 'Youth' },
  { key: 'prayer', label: 'Prayer' },
  { key: 'outreach', label: 'Outreach' },
  { key: 'maintenance', label: 'Maintenance' },
] as const

const churchLabel = computed(() => props.tenant?.name || props.tenant?.slug || 'this church')
const step = ref<'token' | 'details'>('token')
const error = ref('')
const busy = ref(false)
const token = ref('')
const intendedEmail = ref('')
const logo = ref<File>()
const logoPreview = ref('')
const selected = ref<string[]>(['bible-study'])
const customLabel = ref('')
const customName = ref('')
const address = reactive<AddressDraft>({ ...emptyAddress(), type: 'church' })
const admin = reactive({
  firstName: '',
  lastName: '',
  email: '',
  mobileNumber: '',
  password: '',
  confirm: '',
})
const church = reactive({
  name: '',
  website: '',
  email: '',
  phone: '',
  description: '',
})

function passwordProblem(password: string) {
  const bytes = new TextEncoder().encode(password).length
  if (password.length < 12 || bytes > 72) {
    return 'Use at least 12 characters. If you use accented letters or symbols, keep your password under 72 bytes.'
  }
  return ''
}

function selectLogo(file?: File) {
  if (!file || busy.value) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) {
    error.value = 'Choose a PNG, JPEG or WebP logo up to 6 MB.'
    return
  }
  error.value = ''
  logo.value = file
  if (logoPreview.value) URL.revokeObjectURL(logoPreview.value)
  logoPreview.value = URL.createObjectURL(file)
}

function addressPayload() {
  const place = [address.street, address.suburb, address.city].some((value) => value?.trim())
  if (!place) return null
  return {
    type: 'church',
    building: address.building || '',
    unit: address.unit || '',
    streetNumber: address.streetNumber || '',
    street: address.street || '',
    suburb: address.suburb || '',
    city: address.city || '',
    province: address.province || '',
    country: address.country || '',
    postalCode: address.postalCode || '',
    latitude: address.latitude ?? null,
    longitude: address.longitude ?? null,
  }
}

async function exchange() {
  if (busy.value) return
  error.value = ''
  if (!token.value.trim() || !intendedEmail.value.trim()) {
    error.value = 'Enter the provisioning token and the administrator email it was issued for.'
    return
  }
  busy.value = true
  try {
    const session = await exchangeProvisioningToken(token.value.trim(), intendedEmail.value.trim())
    token.value = ''
    admin.email = session.email
    intendedEmail.value = session.email
    step.value = 'details'
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'This setup token could not be used.'
  } finally {
    busy.value = false
  }
}

async function finish() {
  if (busy.value) return
  error.value = ''
  if (!admin.firstName.trim() || !admin.lastName.trim() || !admin.mobileNumber.trim()) {
    error.value = 'Enter the administrator’s name and mobile number.'
    return
  }
  const passwordError = passwordProblem(admin.password)
  if (passwordError) {
    error.value = passwordError
    return
  }
  if (admin.password !== admin.confirm) {
    error.value = 'The passwords don’t match.'
    return
  }
  if (!church.name.trim()) {
    error.value = 'Enter the church name.'
    return
  }
  if (addressPayload() && !address.country?.trim()) {
    error.value = 'Enter a country for the church address.'
    return
  }
  if (selected.value.includes('custom') && !customLabel.value.trim()) {
    error.value = 'Enter a name for the custom ministry type.'
    return
  }
  busy.value = true
  try {
    let logoImageId: number | null = null
    if (logo.value) logoImageId = await uploadSetupLogo(logo.value, admin.email.trim())
    const ministries: { ministryKey: string; name: string; customTypeLabel?: string }[] = selected.value
      .filter((key) => key !== 'custom')
      .map((key) => ({
        ministryKey: key,
        name: builtinMinistries.find((item) => item.key === key)?.label || key,
      }))
    if (selected.value.includes('custom')) {
      ministries.push({
        ministryKey: 'custom',
        name: customName.value.trim() || customLabel.value.trim(),
        customTypeLabel: customLabel.value.trim(),
      })
    }
    await completeTenantSetup({
      admin: {
        firstName: admin.firstName.trim(),
        lastName: admin.lastName.trim(),
        email: admin.email.trim(),
        mobileNumber: admin.mobileNumber.trim(),
        password: admin.password,
      },
      church: {
        name: church.name.trim(),
        website: church.website.trim() || null,
        email: church.email.trim() || null,
        phone: church.phone.trim() || null,
        description: church.description.trim() || null,
        logoImageId,
        address: addressPayload(),
      },
      ministries,
    })
    admin.password = ''
    admin.confirm = ''
    window.location.assign('/login')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Church setup could not be finished.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
    <section class="mx-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div class="mb-6 flex items-center gap-2.5">
        <img :src="flockiLogo" class="size-10 rounded-md object-cover" alt="">
        <div>
          <p class="text-lg font-semibold tracking-tight">Flocki</p>
          <p class="text-sm text-slate-500">Set up {{ churchLabel }}</p>
        </div>
      </div>

      <p v-if="error" class="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ error }}</p>

      <form v-if="step === 'token'" class="space-y-4" @submit.prevent="exchange">
        <h1 class="text-2xl font-semibold">Provisioning</h1>
        <p class="text-sm leading-6 text-slate-600">
          This church address is ready for first-time setup. Enter the single-use token from your Flocki operator and the administrator email it was issued for.
        </p>
        <label class="block text-sm font-medium">Administrator email
          <input id="setup-email" v-model="intendedEmail" type="email" required autocomplete="username" class="app-field mt-1.5">
        </label>
        <label class="block text-sm font-medium">Provisioning token
          <input id="setup-token" v-model="token" type="password" required autocomplete="off" class="app-field mt-1.5">
        </label>
        <button type="submit" class="w-full rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50" :disabled="busy">
          {{ busy ? 'Checking…' : 'Continue' }}
        </button>
      </form>

      <form v-else class="space-y-8" @submit.prevent="finish">
        <section class="space-y-4">
          <h1 class="text-2xl font-semibold">Administrator login</h1>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-medium">First name
              <input id="admin-first-name" v-model="admin.firstName" required class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Last name
              <input id="admin-last-name" v-model="admin.lastName" required class="app-field mt-1.5">
            </label>
          </div>
          <label class="block text-sm font-medium">Email
            <input id="admin-email" v-model="admin.email" type="email" required readonly class="app-field mt-1.5 bg-slate-50">
          </label>
          <label class="block text-sm font-medium">Mobile number
            <input id="admin-mobile" v-model="admin.mobileNumber" type="tel" required class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Password
            <input id="admin-password" v-model="admin.password" type="password" required minlength="12" autocomplete="new-password" class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Confirm password
            <input id="admin-password-confirm" v-model="admin.confirm" type="password" required minlength="12" autocomplete="new-password" class="app-field mt-1.5">
          </label>
        </section>

        <section class="space-y-4">
          <h2 class="text-xl font-semibold">Church details</h2>
          <label class="block text-sm font-medium">Church name
            <input id="church-name" v-model="church.name" required class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Website
            <input id="church-website" v-model="church.website" type="url" class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Email
            <input id="church-email" v-model="church.email" type="email" class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Phone
            <input id="church-phone" v-model="church.phone" type="tel" class="app-field mt-1.5">
          </label>
          <label class="block text-sm font-medium">Description
            <textarea id="church-description" v-model="church.description" rows="3" class="app-field mt-1.5"></textarea>
          </label>
          <label class="block text-sm font-medium">Logo
            <input id="church-logo" type="file" accept="image/png,image/jpeg,image/webp" class="mt-1.5 block w-full text-sm" @change="selectLogo(($event.target as HTMLInputElement).files?.[0])">
          </label>
          <img v-if="logoPreview" :src="logoPreview" alt="Church logo preview" class="max-h-32 rounded-md border border-slate-200">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-medium">Street number
              <input v-model="address.streetNumber" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Street
              <input v-model="address.street" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Suburb
              <input v-model="address.suburb" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">City
              <input v-model="address.city" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Province
              <input v-model="address.province" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Postal code
              <input v-model="address.postalCode" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium sm:col-span-2">Country
              <input v-model="address.country" class="app-field mt-1.5">
            </label>
          </div>
        </section>

        <section class="space-y-3">
          <h2 class="text-xl font-semibold">Activated ministries</h2>
          <p class="text-sm text-slate-600">Choose the ministries this church will use. You can add more later.</p>
          <label v-for="ministry in builtinMinistries" :key="ministry.key" class="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <input v-model="selected" type="checkbox" :value="ministry.key" class="accent-sky-700">
            {{ ministry.label }}
          </label>
          <label class="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <input v-model="selected" type="checkbox" value="custom" class="accent-sky-700">
            Custom type
          </label>
          <div v-if="selected.includes('custom')" class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-medium">Custom type label
              <input id="custom-type-label" v-model="customLabel" class="app-field mt-1.5">
            </label>
            <label class="block text-sm font-medium">Ministry name
              <input id="custom-ministry-name" v-model="customName" class="app-field mt-1.5">
            </label>
          </div>
        </section>

        <button type="submit" class="w-full rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50" :disabled="busy">
          {{ busy ? 'Saving…' : 'Finish setup' }}
        </button>
      </form>
    </section>
  </main>
</template>
