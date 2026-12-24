<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { emptyAddress } from '@/addressForm'
import type { AddressDraft } from '@/components/AddressEntry.vue'
import {
  clearSetupSession,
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

const steps = [
  { key: 'token', label: 'Invitation', title: 'Verify your invitation', description: 'Use the email and setup token sent to you by Flocki.' },
  { key: 'admin', label: 'Administrator', title: 'Create your administrator account', description: 'This is the account you’ll use to manage your church in Flocki.' },
  { key: 'church', label: 'Church profile', title: 'Tell us about your church', description: 'Add your church name and any details you’d like to include. You can update them later.' },
  { key: 'ministries', label: 'Ministries', title: 'Choose your ministries', description: 'Select the ministries your church uses. You can add or change them later.' },
  { key: 'review', label: 'Review', title: 'Ready to get started?', description: 'Review your details before activating your church workspace.' },
] as const
type Step = typeof steps[number]['key']
const step = ref<Step>('token')
const activeIndex = computed(() => steps.findIndex((item) => item.key === step.value))
const activeStep = computed(() => steps[activeIndex.value]!)
const heading = ref<HTMLElement | null>(null)
const errorBox = ref<HTMLElement | null>(null)
const showToken = ref(false)
const showPassword = ref(false)
const expiresAt = ref<string | null>(null)
const churchAddress = computed(() => props.tenant?.slug ? props.tenant.slug + '.flocki.cloud' : 'Your church workspace')
const error = ref('')
const busy = ref(false)
const token = ref('')
const intendedEmail = ref('')
const logo = ref<File>()
const logoInput = ref<HTMLInputElement | null>(null)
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


const addressSummary = computed(() => [
  [address.streetNumber, address.street].filter(Boolean).join(' '),
  address.suburb, address.city, address.province, address.postalCode,
  address.country,
].filter(Boolean).join(', '))
const selectedMinistries = computed(() => [
  ...builtinMinistries.filter(item => selected.value.includes(item.key)).map(item => item.label),
  ...(selected.value.includes('custom') && customLabel.value.trim() ? [customName.value.trim() || customLabel.value.trim()] : []),
])
const validationHint = computed(() => admin.password && passwordProblem(admin.password)
  ? 'Use at least 12 characters and no more than 72 bytes.' : '')
const stepNumber = computed(() => activeIndex.value + 1)
const progress = computed(() => (stepNumber.value / steps.length) * 100)

function goTo(next: Step) {
  error.value = ''
  step.value = next
  showPassword.value = false
  void nextTick(() => heading.value?.focus())
}

function showError(message: string) {
  error.value = message
  void nextTick(() => errorBox.value?.focus())
}

function restartInvitation(message = '') {
  clearSetupSession()
  expiresAt.value = null
  token.value = ''
  showToken.value = false
  admin.password = ''
  admin.confirm = ''
  goTo('token')
  if (message) showError(message)
}

function sessionExpired() {
  if (expiresAt.value && Date.parse(expiresAt.value) <= Date.now()) {
    restartInvitation('Your setup session expired. Enter your invitation again. Your other details are still here.')
    return true
  }
  return false
}

function back() {
  if (busy.value) return
  if (step.value === 'admin') return
  if (activeIndex.value > 1) goTo(steps[activeIndex.value - 1]!.key)
}

function clearLogo() {
  logo.value = undefined
  if (logoPreview.value) URL.revokeObjectURL(logoPreview.value)
  logoPreview.value = ''
  if (logoInput.value) logoInput.value.value = ''
}
onBeforeUnmount(() => {
  if (logoPreview.value) URL.revokeObjectURL(logoPreview.value)
})

function validateAdmin(): string {
  if (!admin.firstName.trim() || !admin.lastName.trim() || !admin.mobileNumber.trim()) return 'Enter the administrator’s name and mobile number.'
  const problem = passwordProblem(admin.password)
  if (problem) return problem
  if (admin.password !== admin.confirm) return 'The passwords don’t match.'
  return ''
}

function validateChurch(): string {
  if (!church.name.trim()) return 'Enter the church name.'
  if (addressPayload() && !address.country?.trim()) return 'Enter a country for the church address.'
  if (!addressPayload() && [address.streetNumber, address.province, address.postalCode].some(v => v?.trim())) {
    return 'Enter a street, suburb or city for the church address, or leave the address blank.'
  }
  return ''
}

function validateMinistries(): string {
  return selected.value.includes('custom') && !customLabel.value.trim() ? 'Enter a name for the custom ministry type.' : ''
}

async function advance() {
  if (busy.value) return
  if (step.value === 'token') return exchange()
  if (sessionExpired()) return
  if (step.value === 'admin') {
    const issue = validateAdmin()
    if (issue) return showError(issue)
    return goTo('church')
  }
  if (step.value === 'church') {
    const issue = validateChurch()
    if (issue) return showError(issue)
    return goTo('ministries')
  }
  if (step.value === 'ministries') {
    const issue = validateMinistries()
    if (issue) return showError(issue)
    return goTo('review')
  }
  return finish()
}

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
    showError('Choose a PNG, JPEG or WebP logo up to 6 MB.')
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
    showError('Enter the setup token and the administrator email it was issued for.')
    return
  }
  busy.value = true
  try {
    const session = await exchangeProvisioningToken(token.value.trim(), intendedEmail.value.trim())
    token.value = ''
    admin.email = session.email
    intendedEmail.value = session.email
    expiresAt.value = session.expiresAt
    showToken.value = false
    goTo('admin')
  } catch (err) {
    showError(err instanceof Error ? err.message : 'This setup token could not be used.')
  } finally {
    busy.value = false
  }
}

async function finish() {
  if (busy.value) return
  error.value = ''
  if (sessionExpired()) return
  const checks = [
    { step: 'admin' as const, issue: validateAdmin() },
    { step: 'church' as const, issue: validateChurch() },
    { step: 'ministries' as const, issue: validateMinistries() },
  ]
  const invalid = checks.find(check => check.issue)
  if (invalid) {
    goTo(invalid.step)
    showError(invalid.issue)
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
    if (!sessionExpired()) showError(err instanceof Error ? err.message : 'Church setup could not be finished.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="setup-shell min-h-screen bg-[#f3f6fa] text-slate-900">
    <div class="mx-auto flex min-h-screen max-w-[1440px] flex-col lg:flex-row">
      <aside class="setup-sidebar relative overflow-hidden bg-[#122c49] px-5 py-5 text-white sm:px-8 lg:w-[340px] lg:shrink-0 lg:rounded-none lg:px-9 lg:py-10">
        <div class="relative z-10">
          <div class="flex items-center gap-3">
            <img :src="flockiLogo" class="size-10 rounded-xl bg-white object-cover ring-1 ring-white/20 sm:size-11" alt="">
            <div>
              <div class="text-xl font-bold tracking-tight">Flocki</div>
              <div class="text-xs font-medium text-sky-200">Church onboarding</div>
            </div>
          </div>
          <div class="mt-10 hidden lg:block">
            <div class="mb-3 text-[11px] font-semibold uppercase tracking-[.18em] text-sky-200">Welcome to Flocki</div>
            <p class="max-w-[240px] text-2xl font-semibold leading-tight tracking-tight">A home for your church.</p>
            <p class="mt-3 text-sm leading-relaxed text-slate-300">Let's get your workspace ready for the people and ministries you serve.</p>
          </div>
          <div class="mt-5 lg:mt-10">
            <div class="flex items-center justify-between lg:hidden">
              <span class="text-sm font-medium">{{ activeStep.label }}</span>
              <span class="text-xs font-semibold text-sky-200">Step {{ stepNumber }} of {{ steps.length }}</span>
            </div>
            <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15 lg:hidden" role="progressbar" :aria-valuenow="stepNumber" :aria-valuemax="steps.length" aria-valuemin="0" aria-label="Setup progress">
              <div class="h-full rounded-full bg-sky-300 transition-[width] motion-reduce:transition-none" :style="{ width: progress + '%' }" />
            </div>
            <ol aria-label="Setup steps" class="hidden space-y-2 lg:block">
              <li v-for="(item, index) in steps" :key="item.key" :aria-current="index === activeIndex ? 'step' : undefined"
                class="flex items-center gap-3 rounded-xl px-3 py-3"
                :class="index === activeIndex ? 'bg-white/12 text-white ring-1 ring-white/15' : index < activeIndex ? 'text-sky-200' : 'text-slate-300'">
                <span class="grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold"
                  :class="index === activeIndex ? 'border-sky-200 bg-sky-200 text-[#122c49]' : index < activeIndex ? 'border-sky-300/50 bg-sky-300/15' : 'border-white/25'">
                  <span v-if="index < activeIndex" aria-hidden="true">✓</span>
                  <span v-else>{{ index + 1 }}</span>
                </span>
                <span class="text-sm font-semibold">{{ item.label }}</span>
                <span v-if="index < activeIndex" class="sr-only">Completed</span>
              </li>
            </ol>
          </div>
          <div class="mt-12 hidden rounded-xl border border-white/15 bg-white/5 p-4 lg:block">
            <div class="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-sky-200">
              <svg class="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>
              Secure setup
            </div>
            <p class="mt-2 break-all text-sm font-semibold text-white">{{ churchAddress }}</p>
            <p class="mt-2 text-xs leading-relaxed text-slate-300">Your church's data stays in its own workspace.</p>
          </div>
        </div>
      </aside>

      <div class="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-10 lg:px-14 lg:py-12">
        <div class="mx-auto max-w-[780px]">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span class="inline-flex max-w-full items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-600 lg:hidden">
              <span class="size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
              <span class="break-all">{{ churchAddress }}</span>
            </span>
            <span class="hidden font-semibold uppercase tracking-widest text-sky-700 lg:inline">Step {{ stepNumber }} of {{ steps.length }}</span>
            <span class="text-slate-500">First-time setup</span>
          </div>
          <section class="rounded-2xl border border-slate-200 bg-white shadow-sm sm:rounded-[24px]">
            <header class="border-b border-slate-100 px-5 pb-5 pt-6 sm:px-9 sm:pb-6 sm:pt-9">
              <div class="mb-3 grid size-11 place-items-center rounded-2xl bg-sky-50 text-sky-700" aria-hidden="true">
                <svg v-if="step === 'token'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="m5 8 7 5 7-5"/></svg>
                <svg v-else-if="step === 'admin'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>
                <svg v-else-if="step === 'church'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V11l9-7 9 7v10H3ZM12 4V1M10 2h4M10 21v-5h4v5"/></svg>
                <svg v-else-if="step === 'ministries'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65"><circle cx="12" cy="7" r="3"/><circle cx="4" cy="10" r="2"/><circle cx="20" cy="10" r="2"/><path d="M6 21v-3a6 6 0 0 1 12 0v3M1 20v-3a3 3 0 0 1 3-3M23 20v-3a3 3 0 0 0-3-3"/></svg>
                <svg v-else width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>
              </div>
              <h1 ref="heading" tabindex="-1" class="text-2xl font-bold leading-tight tracking-tight text-slate-900 outline-none sm:text-[29px]">{{ activeStep.title }}</h1>
              <p class="mt-2 max-w-[610px] text-sm leading-6 text-slate-600 sm:text-[15px]">{{ activeStep.description }}</p>
            </header>

            <form @submit.prevent="advance">
              <div class="px-5 py-6 sm:px-9 sm:py-8">
                <p v-if="error" ref="errorBox" tabindex="-1" class="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm leading-relaxed text-red-800 outline-none" role="alert">{{ error }}</p>

                <fieldset v-if="step === 'token'" :disabled="busy" class="min-w-0 space-y-5">
                  <label class="setup-label" for="setup-email">Administrator email <span class="text-sky-700">*</span>
                    <input id="setup-email" v-model="intendedEmail" type="email" required autocomplete="username" placeholder="you@church.org" class="setup-field">
                  </label>
                  <label class="setup-label" for="setup-token">Setup token <span class="text-sky-700">*</span></label>
                  <div class="setup-input-action -mt-3">
                    <input id="setup-token" v-model="token" :type="showToken ? 'text' : 'password'" required autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="Paste your setup token" class="setup-field" aria-describedby="token-help">
                    <button type="button" class="setup-reveal" :aria-label="showToken ? 'Hide setup token' : 'Show setup token'" @click="showToken = !showToken">{{ showToken ? 'Hide' : 'Show' }}</button>
                  </div>
                  <p id="token-help" class="-mt-2 text-xs leading-relaxed text-slate-500">Your token is single-use and valid for 24 hours. Use the email address it was issued to.</p>
                  <div class="rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-sm leading-relaxed text-sky-900">
                    <strong class="block font-semibold">Can't find your invitation?</strong>
                    Ask your Flocki operator to resend your setup details. No church data is created until you finish the wizard.
                  </div>
                </fieldset>

                <fieldset v-else-if="step === 'admin'" :disabled="busy" class="min-w-0 space-y-5">
                  <div class="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
                    <span class="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-700" aria-hidden="true">✓</span>
                    <span>Invitation verified. Your administrator email is confirmed.</span>
                  </div>
                  <div class="grid gap-5 sm:grid-cols-2">
                    <label class="setup-label" for="admin-first-name">First name <span class="text-sky-700">*</span>
                      <input id="admin-first-name" v-model="admin.firstName" required autocomplete="given-name" class="setup-field">
                    </label>
                    <label class="setup-label" for="admin-last-name">Last name <span class="text-sky-700">*</span>
                      <input id="admin-last-name" v-model="admin.lastName" required autocomplete="family-name" class="setup-field">
                    </label>
                  </div>
                  <label class="setup-label" for="admin-email">Email address
                    <input id="admin-email" v-model="admin.email" type="email" required readonly autocomplete="username" class="setup-field !bg-slate-100 text-slate-600">
                  </label>
                  <label class="setup-label" for="admin-mobile">Mobile number <span class="text-sky-700">*</span>
                    <input id="admin-mobile" v-model="admin.mobileNumber" type="tel" required autocomplete="tel" placeholder="+27" class="setup-field">
                  </label>
                  <div class="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label for="admin-password" class="setup-label">Password <span class="text-sky-700">*</span></label>
                      <div class="setup-input-action">
                        <input id="admin-password" v-model="admin.password" :type="showPassword ? 'text' : 'password'" required minlength="12" autocomplete="new-password" class="setup-field" aria-describedby="password-help">
                        <button type="button" class="setup-reveal" :aria-label="showPassword ? 'Hide password' : 'Show password'" @click="showPassword = !showPassword">{{ showPassword ? 'Hide' : 'Show' }}</button>
                      </div>
                    </div>
                    <label class="setup-label" for="admin-password-confirm">Confirm password <span class="text-sky-700">*</span>
                      <input id="admin-password-confirm" v-model="admin.confirm" :type="showPassword ? 'text' : 'password'" required minlength="12" autocomplete="new-password" class="setup-field">
                    </label>
                  </div>
                  <p id="password-help" class="-mt-2 text-xs text-slate-500">{{ validationHint || 'Use at least 12 characters for a strong password.' }}</p>
                </fieldset>

                <fieldset v-else-if="step === 'church'" :disabled="busy" class="min-w-0 space-y-6">
                  <label class="setup-label" for="church-name">Church name <span class="text-sky-700">*</span>
                    <input id="church-name" v-model="church.name" required autocomplete="organization" placeholder="e.g. Midrand Chapel" class="setup-field">
                  </label>
                  <div class="rounded-xl border border-slate-200 p-4 sm:p-5">
                    <h2 class="text-sm font-semibold text-slate-800">Church logo <span class="font-normal text-slate-400">· Optional</span></h2>
                    <div class="mt-3 flex items-center gap-4">
                      <div class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
                        <img v-if="logoPreview" :src="logoPreview" alt="Church logo preview" class="h-full w-full object-contain">
                        <svg v-else width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="8" r="2"/><path d="m4 18 6-5 4 3 6-7"/></svg>
                      </div>
                      <div class="min-w-0 flex-1">
                        <label for="church-logo" class="inline-flex cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-sky-500">
                          {{ logoPreview ? 'Change logo' : 'Upload logo' }}
                          <input id="church-logo" ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="selectLogo(($event.target as HTMLInputElement).files?.[0])">
                        </label>
                        <button v-if="logoPreview" type="button" class="ml-3 text-xs font-semibold text-slate-500 hover:text-red-700" @click="clearLogo">Remove</button>
                        <p class="mt-2 text-xs text-slate-500">PNG, JPG or WebP, up to 6 MB</p>
                      </div>
                    </div>
                  </div>
                  <div class="space-y-4">
                    <div>
                      <h2 class="text-base font-semibold">Contact information <span class="font-normal text-slate-400">· Optional</span></h2>
                      <p class="mt-1 text-xs text-slate-500">These are your church's contact details, not your personal login.</p>
                    </div>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <label class="setup-label" for="church-email">Church email
                        <input id="church-email" v-model="church.email" type="email" autocomplete="off" placeholder="info@church.org" class="setup-field">
                      </label>
                      <label class="setup-label" for="church-phone">Church phone
                        <input id="church-phone" v-model="church.phone" type="tel" autocomplete="off" class="setup-field">
                      </label>
                    </div>
                    <label class="setup-label" for="church-website">Website
                      <input id="church-website" v-model="church.website" type="url" placeholder="https://yourchurch.org" class="setup-field">
                    </label>
                    <label class="setup-label" for="church-description">About your church
                      <textarea id="church-description" v-model="church.description" rows="3" placeholder="A short introduction to your church" class="setup-field resize-y"></textarea>
                    </label>
                  </div>
                  <details class="rounded-xl border border-slate-200 p-4 sm:p-5" :open="Boolean(addressPayload()) || undefined">
                    <summary class="cursor-pointer text-sm font-semibold text-slate-800">Church address <span class="font-normal text-slate-400">· Optional</span></summary>
                    <div class="mt-5 grid gap-4 sm:grid-cols-2">
                      <label class="setup-label" for="address-number">Street number<input id="address-number" v-model="address.streetNumber" class="setup-field"></label>
                      <label class="setup-label" for="address-street">Street<input id="address-street" v-model="address.street" class="setup-field"></label>
                      <label class="setup-label" for="address-suburb">Suburb<input id="address-suburb" v-model="address.suburb" class="setup-field"></label>
                      <label class="setup-label" for="address-city">City<input id="address-city" v-model="address.city" class="setup-field"></label>
                      <label class="setup-label" for="address-province">Province<input id="address-province" v-model="address.province" class="setup-field"></label>
                      <label class="setup-label" for="address-postcode">Postal code<input id="address-postcode" v-model="address.postalCode" class="setup-field"></label>
                      <label class="setup-label sm:col-span-2" for="address-country">Country<input id="address-country" v-model="address.country" class="setup-field"></label>
                    </div>
                  </details>
                </fieldset>

                <fieldset v-else-if="step === 'ministries'" :disabled="busy" class="min-w-0 space-y-4">
                  <div class="flex items-center justify-between gap-2 text-sm">
                    <span class="font-semibold text-slate-700">Available ministries</span>
                    <span class="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{{ selected.length }} selected</span>
                  </div>
                  <div class="grid gap-2.5 sm:grid-cols-2">
                    <label v-for="ministry in builtinMinistries" :key="ministry.key" class="setup-choice" :class="{ 'setup-choice-selected': selected.includes(ministry.key) }">
                      <input v-model="selected" type="checkbox" :value="ministry.key" class="size-4 shrink-0 accent-sky-700">
                      <span>{{ ministry.label }}</span>
                    </label>
                  </div>
                  <label class="setup-choice" :class="{ 'setup-choice-selected': selected.includes('custom') }">
                    <input v-model="selected" type="checkbox" value="custom" class="size-4 shrink-0 accent-sky-700">
                    <span>Other / custom ministry</span>
                  </label>
                  <div v-if="selected.includes('custom')" class="grid gap-4 rounded-xl border border-sky-100 bg-sky-50/50 p-4 sm:grid-cols-2">
                    <label class="setup-label" for="custom-type-label">Ministry type <span class="text-sky-700">*</span>
                      <input id="custom-type-label" v-model="customLabel" required placeholder="e.g. Media" class="setup-field">
                    </label>
                    <label class="setup-label" for="custom-ministry-name">Display name (optional)
                      <input id="custom-ministry-name" v-model="customName" placeholder="e.g. Media team" class="setup-field">
                    </label>
                  </div>
                  <p class="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">Not sure yet? You can set up or change ministries anytime after signing in.</p>
                </fieldset>

                <fieldset v-else :disabled="busy" class="min-w-0 space-y-4">
                  <div class="setup-review-card">
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">Administrator</h2><button type="button" class="setup-edit" aria-label="Edit administrator" @click="goTo('admin')">Edit</button></div>
                    <p class="mt-3 font-semibold text-slate-800">{{ admin.firstName }} {{ admin.lastName }}</p>
                    <p class="mt-1 break-all text-sm text-slate-600">{{ admin.email }}</p>
                    <p class="mt-1 text-sm text-slate-600">{{ admin.mobileNumber }}</p>
                  </div>
                  <div class="setup-review-card">
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">Church profile</h2><button type="button" class="setup-edit" aria-label="Edit church profile" @click="goTo('church')">Edit</button></div>
                    <div class="mt-3 flex items-start gap-3">
                      <img v-if="logoPreview" :src="logoPreview" alt="" class="size-12 shrink-0 rounded-lg border border-slate-200 object-contain">
                      <div class="min-w-0 flex-1">
                        <p class="font-semibold text-slate-800">{{ church.name }}</p>
                        <p class="mt-1 break-all text-sm text-slate-600">{{ churchAddress }}</p>
                        <p v-if="addressPayload()" class="mt-1 text-sm text-slate-600">{{ addressSummary }}</p>
                        <p v-if="church.email" class="mt-1 break-all text-sm text-slate-600">{{ church.email }}</p>
                        <p v-if="church.phone" class="mt-1 text-sm text-slate-600">{{ church.phone }}</p>
                        <p v-if="church.website" class="mt-1 break-all text-sm text-slate-600">{{ church.website }}</p>
                        <p v-if="church.description" class="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">{{ church.description }}</p>
                      </div>
                    </div>
                  </div>
                  <div class="setup-review-card">
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">Ministries</h2><button type="button" class="setup-edit" aria-label="Edit ministries" @click="goTo('ministries')">Edit</button></div>
                    <div v-if="selectedMinistries.length" class="mt-3 flex flex-wrap gap-2">
                      <span v-for="(ministry, index) in selectedMinistries" :key="index" class="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800">{{ ministry }}</span>
                    </div>
                    <p v-else class="mt-3 text-sm text-slate-500">None selected. You can add ministries later.</p>
                  </div>
                  <div class="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-sm leading-relaxed text-emerald-900">
                    <strong class="block font-semibold">You're almost there.</strong> When you activate your workspace, Flocki will create your first administrator and take you to the sign-in page.
                  </div>
                </fieldset>
              </div>

              <footer class="flex flex-col-reverse gap-3 border-t border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-9 sm:py-6">
                <button v-if="activeIndex > 1" type="button" :disabled="busy" class="setup-secondary" @click="back">← Back</button>
                <button v-else-if="step === 'admin'" type="button" :disabled="busy" class="setup-secondary" @click="restartInvitation()">Use a different invitation</button>
                <span v-else class="text-center text-xs text-slate-500 sm:text-left">Your details are kept private.</span>
                <button type="submit" :disabled="busy" class="setup-primary">
                  <span v-if="busy" class="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" aria-hidden="true" />
                  {{ busy ? (step === 'token' ? 'Verifying…' : 'Activating…') : step === 'review' ? 'Activate church workspace' : step === 'token' ? 'Verify invitation' : 'Continue' }}
                  <span v-if="!busy" aria-hidden="true">→</span>
                </button>
              </footer>
            </form>
          </section>
          <p class="mt-5 text-center text-xs leading-relaxed text-slate-500">Flocki · Built for your church</p>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.setup-sidebar::after {
  position: absolute;
  inset: auto -160px -200px auto;
  width: 440px;
  height: 440px;
  border-radius: 50%;
  border: 1px solid rgb(125 211 252 / .15);
  box-shadow: 0 0 0 45px rgb(125 211 252 / .035), 0 0 0 90px rgb(125 211 252 / .025);
  pointer-events: none;
  content: '';
}
.setup-label { display: block; color: #334155; font-size: .875rem; font-weight: 600; }
.setup-field {
  display: block; width: 100%; min-width: 0; min-height: 46px; margin-top: .5rem;
  border: 1px solid #cbd5e1; border-radius: 10px; background: white; padding: .7rem .85rem;
  font: inherit; font-weight: 400; font-size: 1rem; color: #0f172a;
  transition: border-color .15s, box-shadow .15s;
}
.setup-field:focus { outline: none; border-color: #0284c7; box-shadow: 0 0 0 3px #e0f2fe; }
.setup-field::placeholder { color: #94a3b8; }
.setup-field:disabled { background-color: #f8fafc; }
.setup-input-action { position: relative; }
.setup-input-action .setup-field { padding-right: 4.7rem; }
.setup-reveal { position: absolute; right: .6rem; top: 50%; transform: translateY(-50%); color: #0369a1; font-size: .75rem; font-weight: 600; padding: .4rem .5rem; border-radius: 6px; }
.setup-reveal:hover { background: #f0f9ff; }
.setup-primary, .setup-secondary { min-height: 46px; padding: .7rem 1.2rem; border-radius: 10px; font-size: .875rem; font-weight: 600; display: inline-flex; justify-content: center; align-items: center; gap: .65rem; }
.setup-primary { background: #0369a1; color: white; }
.setup-primary:hover { background: #075985; }
.setup-secondary { background: white; color: #475569; border: 1px solid #e2e8f0; }
.setup-secondary:hover { background: #f8fafc; }
.setup-primary:disabled, .setup-secondary:disabled { opacity: .55; cursor: wait; }
.setup-primary:focus-visible, .setup-secondary:focus-visible, .setup-reveal:focus-visible, .setup-edit:focus-visible { outline: 3px solid #7dd3fc; outline-offset: 2px; }
.setup-choice { display: flex; align-items: center; gap: .7rem; min-height: 49px; padding: .65rem .85rem; border: 1px solid #e2e8f0; border-radius: 10px; color: #334155; font-size: .875rem; font-weight: 500; cursor: pointer; }
.setup-choice:hover { border-color: #94a3b8; }
.setup-choice-selected { border-color: #7dd3fc; background: #f0f9ff; color: #075985; font-weight: 600; }
.setup-review-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; }
.setup-edit { color: #0369a1; font-size: .875rem; font-weight: 600; }
@media (min-width: 640px) { .setup-field { font-size: .875rem; } .setup-primary { min-width: 190px; } }
@media (prefers-reduced-motion: reduce) { .setup-field { transition: none; } }
</style>
