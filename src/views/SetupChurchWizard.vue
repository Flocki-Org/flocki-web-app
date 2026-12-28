<script setup lang="ts">
import { tr } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import { language, setLanguage } from '@/i18n'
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

const isDemo = computed(() => props.tenant?.is_demo === true)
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
const activeStep = computed(() => isDemo.value && step.value === 'ministries' ? { ...steps[activeIndex.value]!, title: 'All ministries included', description: 'A complete set of ministries and sample records will be created when you activate this demo workspace.' } : steps[activeIndex.value]!)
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
const selected = ref<string[]>(isDemo.value ? builtinMinistries.map(item => item.key) : ['bible-study'])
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
  if (!admin.firstName.trim() || !admin.lastName.trim() || !admin.mobileNumber.trim()) return tr('Enter the administrator’s name and mobile number.')
  const problem = passwordProblem(admin.password)
  if (problem) return problem
  if (admin.password !== admin.confirm) return tr('The passwords don’t match.')
  return ''
}

function validateChurch(): string {
  if (!church.name.trim()) return tr('Enter the church name.')
  if (addressPayload() && !address.country?.trim()) return tr('Enter a country for the church address.')
  if (!addressPayload() && [address.streetNumber, address.province, address.postalCode].some(v => v?.trim())) {
    return tr('Enter a street, suburb or city for the church address, or leave the address blank.')
  }
  return ''
}

function validateMinistries(): string {
  return selected.value.includes('custom') && !customLabel.value.trim() ? tr('Enter a name for the custom ministry type.') : ''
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
    return tr('Use at least 12 characters. If you use accented letters or symbols, keep your password under 72 bytes.')
  }
  return ''
}

function selectLogo(file?: File) {
  if (!file || busy.value) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) {
    showError(tr('Choose a PNG, JPEG or WebP logo up to 6 MB.'))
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
    showError(tr('Enter the setup token and the administrator email it was issued for.'))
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
    showError(err instanceof Error ? err.message : tr('This setup token could not be used.'))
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
        ...(language.value === 'en' ? {} : { defaultLocale: language.value }),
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
    if (!sessionExpired()) showError(err instanceof Error ? err.message : tr('Church setup could not be finished.'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="setup-shell">
    <header class="setup-topbar">
      <div class="setup-topbar-inner">
        <div class="setup-brand">
          <img :src="flockiLogo" width="40" height="40" alt="" class="setup-brand-logo">
          <div>
            <p class="setup-brand-name">Flocki</p>
            <p class="setup-brand-subtitle">{{ tr('Church setup') }}</p>
          </div>
        </div>
        <div class="setup-tenant">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>
          <span>{{ churchAddress }}</span>
          <span v-if="isDemo" class="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">{{ tr('Demo') }}</span>
        </div>
      </div>
    </header>
    <div class="setup-page">
      <div class="setup-intro">
        <div>
          <p class="setup-eyebrow">{{ tr('First-time setup') }}</p>
          <p class="setup-intro-title">{{ tr('Welcome to your workspace') }}</p>
        </div>
        <span class="setup-step-count">{{ tr('Step') }} <strong>{{ stepNumber }}</strong> {{ tr('of') }} {{ steps.length }}</span>
      </div>
      <nav :aria-label="tr('Setup progress')" class="setup-stepper">
        <ol class="setup-step-list">
          <li v-for="(item, index) in steps" :key="item.key" :aria-current="index === activeIndex ? 'step' : undefined"
              class="setup-step" :class="{ 'setup-step-current': index === activeIndex, 'setup-step-done': index < activeIndex }">
            <span class="setup-step-dot" aria-hidden="true">
              <svg v-if="index < activeIndex" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>
              <span v-else>{{ index + 1 }}</span>
            </span>
            <span class="setup-step-label">{{ tr(item.label) }}</span>
            <span v-if="index < activeIndex" class="sr-only">{{ tr('Completed') }}</span>
          </li>
        </ol>
        <p class="setup-current-label">{{ tr(activeStep.label) }}</p>
      </nav>
      <section class="setup-panel">
            <header class="setup-panel-header">
              <div class="setup-stage-icon" aria-hidden="true">
                <svg v-if="step === 'token'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="m5 8 7 5 7-5"/></svg>
                <svg v-else-if="step === 'admin'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>
                <svg v-else-if="step === 'church'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V11l9-7 9 7v10H3ZM12 4V1M10 2h4M10 21v-5h4v5"/></svg>
                <svg v-else-if="step === 'ministries'" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65"><circle cx="12" cy="7" r="3"/><circle cx="4" cy="10" r="2"/><circle cx="20" cy="10" r="2"/><path d="M6 21v-3a6 6 0 0 1 12 0v3M1 20v-3a3 3 0 0 1 3-3M23 20v-3a3 3 0 0 0-3-3"/></svg>
                <svg v-else width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>
              </div>
              <h1 ref="heading" tabindex="-1" class="setup-heading">{{ tr(activeStep.title) }}</h1>
              <p class="setup-description">{{ tr(activeStep.description) }}</p>
            </header>

            <form @submit.prevent="advance">
              <div class="setup-panel-content">
                <div v-if="isDemo" class="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
                  <strong>{{ tr('Demo workspace.') }}</strong> {{ tr('Flocki will enable all ministries and populate comprehensive fictional sample data at activation. Do not enter real church records here; demo data and edits can be permanently wiped.') }}
                </div>
                <p v-if="error" ref="errorBox" tabindex="-1" class="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm leading-relaxed text-red-800 outline-none" role="alert">{{ error }}</p>

                <fieldset v-if="step === 'token'" :disabled="busy" class="min-w-0 space-y-5">
                  <label class="setup-label" for="setup-email">{{ tr('Administrator email') }} <span class="text-sky-700">*</span>
                    <input id="setup-email" v-model="intendedEmail" type="email" required autocomplete="username" placeholder="you@church.org" class="setup-field">
                  </label>
                  <div>
                    <label class="setup-label" for="setup-token">{{ tr('Setup token') }} <span class="text-sky-700">*</span></label>
                    <div class="setup-input-action">
                      <input id="setup-token" v-model="token" :type="showToken ? 'text' : 'password'" required autocomplete="off" spellcheck="false" autocapitalize="none" :placeholder="tr('Paste your setup token')" class="setup-field" aria-describedby="token-help">
                      <button type="button" class="setup-reveal" :aria-label="showToken ? tr('Hide setup token') : tr('Show setup token')" @click="showToken = !showToken">{{ showToken ? tr('Hide') : tr('Show') }}</button>
                    </div>
                    <p id="token-help" class="mt-2 text-xs leading-relaxed text-slate-500">{{ tr('Your token is single-use and valid for 24 hours. Use the email address it was issued to.') }}</p>
                  </div>
                  <div class="rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-sm leading-relaxed text-sky-900">
                    <strong class="block font-semibold">{{ tr('Can\'t find your invitation?') }}</strong>
                    {{ tr('Ask your Flocki operator to resend your setup details. No church data is created until you finish the wizard.') }}
                  </div>
                </fieldset>

                <fieldset v-else-if="step === 'admin'" :disabled="busy" class="min-w-0 space-y-5">
                  <div class="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
                    <span class="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-700" aria-hidden="true">✓</span>
                    <span>{{ tr('Invitation verified. Your administrator email is confirmed.') }}</span>
                  </div>
                  <div class="grid gap-5 sm:grid-cols-2">
                    <label class="setup-label" for="admin-first-name">{{ tr('First name') }} <span class="text-sky-700">*</span>
                      <input id="admin-first-name" v-model="admin.firstName" required autocomplete="given-name" class="setup-field">
                    </label>
                    <label class="setup-label" for="admin-last-name">{{ tr('Last name') }} <span class="text-sky-700">*</span>
                      <input id="admin-last-name" v-model="admin.lastName" required autocomplete="family-name" class="setup-field">
                    </label>
                  </div>
                  <label class="setup-label" for="admin-email">{{ tr('Email address') }}
                    <input id="admin-email" v-model="admin.email" type="email" required readonly autocomplete="username" class="setup-field !bg-slate-100 text-slate-600">
                  </label>
                  <label class="setup-label" for="admin-mobile">{{ tr('Mobile number') }} <span class="text-sky-700">*</span>
                    <input id="admin-mobile" v-model="admin.mobileNumber" type="tel" required autocomplete="tel" placeholder="+27" class="setup-field">
                  </label>
                  <div class="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label for="admin-password" class="setup-label">{{ tr('Password') }} <span class="text-sky-700">*</span></label>
                      <div class="setup-input-action">
                        <input id="admin-password" v-model="admin.password" :type="showPassword ? 'text' : 'password'" required minlength="12" autocomplete="new-password" class="setup-field" aria-describedby="password-help">
                        <button type="button" class="setup-reveal" :aria-label="showPassword ? tr('Hide password') : tr('Show password')" @click="showPassword = !showPassword">{{ showPassword ? tr('Hide') : tr('Show') }}</button>
                      </div>
                    </div>
                    <label class="setup-label" for="admin-password-confirm">{{ tr('Confirm password') }} <span class="text-sky-700">*</span>
                      <input id="admin-password-confirm" v-model="admin.confirm" :type="showPassword ? 'text' : 'password'" required minlength="12" autocomplete="new-password" class="setup-field">
                    </label>
                  </div>
                  <p id="password-help" class="-mt-2 text-xs text-slate-500">{{ validationHint || tr('Use at least 12 characters for a strong password.') }}</p>
                </fieldset>

                <fieldset v-else-if="step === 'church'" :disabled="busy" class="min-w-0 space-y-6">
                  <LanguageChoice :model-value="language" @update:model-value="setLanguage" />
                  <label class="setup-label" for="church-name">{{ tr('Church name') }} <span class="text-sky-700">*</span>
                    <input id="church-name" v-model="church.name" required autocomplete="organization" :placeholder="tr('e.g. Midrand Chapel')" class="setup-field">
                  </label>
                  <div class="rounded-xl border border-slate-200 p-4 sm:p-5">
                    <h2 class="text-sm font-semibold text-slate-800">{{ tr('Church logo') }} <span class="font-normal text-slate-400">{{ tr('· Optional') }}</span></h2>
                    <div class="mt-3 flex items-center gap-4">
                      <div class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
                        <img v-if="logoPreview" :src="logoPreview" :alt="tr('Church logo preview')" class="h-full w-full object-contain">
                        <svg v-else width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="8" r="2"/><path d="m4 18 6-5 4 3 6-7"/></svg>
                      </div>
                      <div class="min-w-0 flex-1">
                        <label for="church-logo" class="inline-flex cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-sky-500">
                          {{ logoPreview ? tr('Change logo') : tr('Upload logo') }}
                          <input id="church-logo" ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="selectLogo(($event.target as HTMLInputElement).files?.[0])">
                        </label>
                        <button v-if="logoPreview" type="button" class="ml-3 text-xs font-semibold text-slate-500 hover:text-red-700" @click="clearLogo">{{ tr('Remove') }}</button>
                        <p class="mt-2 text-xs text-slate-500">{{ tr('PNG, JPG or WebP, up to 6 MB') }}</p>
                      </div>
                    </div>
                  </div>
                  <div class="space-y-4">
                    <div>
                      <h2 class="text-base font-semibold">{{ tr('Contact information') }} <span class="font-normal text-slate-400">{{ tr('· Optional') }}</span></h2>
                      <p class="mt-1 text-xs text-slate-500">{{ tr('These are your church\'s contact details, not your personal login.') }}</p>
                    </div>
                    <div class="grid gap-4 sm:grid-cols-2">
                      <label class="setup-label" for="church-email">{{ tr('Church email') }}
                        <input id="church-email" v-model="church.email" type="email" autocomplete="off" placeholder="info@church.org" class="setup-field">
                      </label>
                      <label class="setup-label" for="church-phone">{{ tr('Church phone') }}
                        <input id="church-phone" v-model="church.phone" type="tel" autocomplete="off" class="setup-field">
                      </label>
                    </div>
                    <label class="setup-label" for="church-website">{{ tr('Website') }}
                      <input id="church-website" v-model="church.website" type="url" placeholder="https://yourchurch.org" class="setup-field">
                    </label>
                    <label class="setup-label" for="church-description">{{ tr('About your church') }}
                      <textarea id="church-description" v-model="church.description" rows="3" :placeholder="tr('A short introduction to your church')" class="setup-field resize-y"></textarea>
                    </label>
                  </div>
                  <details class="rounded-xl border border-slate-200 p-4 sm:p-5" :open="Boolean(addressPayload()) || undefined">
                    <summary class="cursor-pointer text-sm font-semibold text-slate-800">{{ tr('Church address') }} <span class="font-normal text-slate-400">{{ tr('· Optional') }}</span></summary>
                    <div class="mt-5 grid gap-4 sm:grid-cols-2">
                      <label class="setup-label" for="address-number">{{ tr('Street number') }}<input id="address-number" v-model="address.streetNumber" class="setup-field"></label>
                      <label class="setup-label" for="address-street">{{ tr('Street') }}<input id="address-street" v-model="address.street" class="setup-field"></label>
                      <label class="setup-label" for="address-suburb">{{ tr('Suburb') }}<input id="address-suburb" v-model="address.suburb" class="setup-field"></label>
                      <label class="setup-label" for="address-city">{{ tr('City') }}<input id="address-city" v-model="address.city" class="setup-field"></label>
                      <label class="setup-label" for="address-province">{{ tr('Province') }}<input id="address-province" v-model="address.province" class="setup-field"></label>
                      <label class="setup-label" for="address-postcode">{{ tr('Postal code') }}<input id="address-postcode" v-model="address.postalCode" class="setup-field"></label>
                      <label class="setup-label sm:col-span-2" for="address-country">{{ tr('Country') }}<input id="address-country" v-model="address.country" class="setup-field"></label>
                    </div>
                  </details>
                </fieldset>

                <fieldset v-else-if="step === 'ministries'" :disabled="busy" class="min-w-0 space-y-4">
                  <div class="flex items-center justify-between gap-2 text-sm">
                    <span class="font-semibold text-slate-700">{{ tr('Available ministries') }}</span>
                    <span class="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">{{ selected.length }} {{ tr('selected') }}</span>
                  </div>
                  <div class="grid gap-2.5 sm:grid-cols-2">
                    <label v-for="ministry in builtinMinistries" :key="ministry.key" class="setup-choice" :class="{ 'setup-choice-selected': selected.includes(ministry.key) }">
                      <input v-model="selected" :disabled="isDemo" type="checkbox" :value="ministry.key" class="size-4 shrink-0 accent-sky-700">
                      <span>{{ tr(ministry.label) }}</span>
                    </label>
                  </div>
                  <label v-if="!isDemo" class="setup-choice" :class="{ 'setup-choice-selected': selected.includes('custom') }">
                    <input v-model="selected" type="checkbox" value="custom" class="size-4 shrink-0 accent-sky-700">
                    <span>{{ tr('Other / custom ministry') }}</span>
                  </label>
                  <div v-if="selected.includes('custom')" class="grid gap-4 rounded-xl border border-sky-100 bg-sky-50/50 p-4 sm:grid-cols-2">
                    <label class="setup-label" for="custom-type-label">{{ tr('Ministry type') }} <span class="text-sky-700">*</span>
                      <input id="custom-type-label" v-model="customLabel" required :placeholder="tr('e.g. Media')" class="setup-field">
                    </label>
                    <label class="setup-label" for="custom-ministry-name">{{ tr('Display name (optional)') }}
                      <input id="custom-ministry-name" v-model="customName" :placeholder="tr('e.g. Media team')" class="setup-field">
                    </label>
                  </div>
                  <p class="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">{{ tr('Not sure yet? You can set up or change ministries anytime after signing in.') }}</p>
                </fieldset>

                <fieldset v-else :disabled="busy" class="min-w-0 space-y-4">
                  <div class="setup-review-card">
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">{{ tr('Administrator') }}</h2><button type="button" class="setup-edit" :aria-label="tr('Edit administrator')" @click="goTo('admin')">{{ tr('Edit') }}</button></div>
                    <p class="mt-3 font-semibold text-slate-800">{{ admin.firstName }} {{ admin.lastName }}</p>
                    <p class="mt-1 break-all text-sm text-slate-600">{{ admin.email }}</p>
                    <p class="mt-1 text-sm text-slate-600">{{ admin.mobileNumber }}</p>
                  </div>
                  <div class="setup-review-card">
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">{{ tr('Church profile') }}</h2><button type="button" class="setup-edit" :aria-label="tr('Edit church profile')" @click="goTo('church')">{{ tr('Edit') }}</button></div>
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
                    <div class="flex items-center justify-between"><h2 class="text-base font-semibold">{{ tr('Ministries') }}</h2><button type="button" class="setup-edit" :aria-label="tr('Edit ministries')" @click="goTo('ministries')">{{ tr('Edit') }}</button></div>
                    <div v-if="selectedMinistries.length" class="mt-3 flex flex-wrap gap-2">
                      <span v-for="(ministry, index) in selectedMinistries" :key="index" class="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800">{{ ministry }}</span>
                    </div>
                    <p v-else class="mt-3 text-sm text-slate-500">{{ tr('None selected. You can add ministries later.') }}</p>
                  </div>
                  <div class="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-sm leading-relaxed text-emerald-900">
                    <strong class="block font-semibold">{{ tr('You\'re almost there.') }}</strong> {{ tr('When you activate your workspace, Flocki will create your first administrator and take you to the sign-in page.') }}
                  </div>
                </fieldset>
              </div>

              <footer class="setup-panel-footer">
                <button v-if="activeIndex > 1" type="button" :disabled="busy" class="setup-secondary" @click="back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg> {{ tr('Back') }}</button>
                <button v-else-if="step === 'admin'" type="button" :disabled="busy" class="setup-secondary setup-secondary-quiet" @click="restartInvitation()">{{ tr('Use a different invitation') }}</button>
                <span v-else class="setup-footer-note">{{ tr('Your details are kept private.') }}</span>
                <button type="submit" :disabled="busy" class="setup-primary">
                  <span v-if="busy" class="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" aria-hidden="true" />
                  {{ busy ? (step === 'token' ? tr('Verifying…') : tr('Activating…')) : step === 'review' ? tr('Activate church workspace') : step === 'token' ? tr('Verify invitation') : tr('Continue') }}
                  <svg v-if="!busy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                </button>
              </footer>
            </form>
      </section>
      <p class="setup-bottom-note">{{ tr('Flocki · Built for your church') }}</p>
    </div>
  </main>
</template>

<style>
.setup-shell {
  --setup-ink: #172b45;
  --setup-muted: #68788c;
  --setup-line: #e1e7ee;
  --setup-accent: #1469a1;
  --setup-soft: #edf6fb;
  min-height: 100vh;
  min-height: 100dvh;
  background: #f4f7fa;
  background: radial-gradient(ellipse at 50% 0%, #edf5fb 0, #f4f7fa 52%);
  color: var(--setup-ink);
}
.setup-shell *, .setup-shell *::before, .setup-shell *::after { box-sizing: border-box; }
.setup-shell .setup-topbar { background: #fff; border-bottom: 1px solid var(--setup-line); }
.setup-shell .setup-topbar-inner { width: min(100%, 1120px); display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 16px 28px; margin: 0 auto; }
.setup-shell .setup-brand { display: flex; align-items: center; gap: 11px; flex-shrink: 0; }
.setup-shell .setup-brand-logo { width: 40px; height: 40px; border: 1px solid #e5ecf2; border-radius: 11px; object-fit: cover; }
.setup-shell .setup-brand-name { font-size: 19px; font-weight: 700; letter-spacing: -.035em; line-height: 1.14; margin: 0; }
.setup-shell .setup-brand-subtitle { margin: 4px 0 0; color: var(--setup-muted); font-size: 11px; line-height: 1.15; font-weight: 500; }
.setup-shell .setup-tenant { display: flex; align-items: center; gap: 7px; min-width: 0; overflow-wrap: anywhere; background: #f5f8fb; border: 1px solid #e3e9ef; border-radius: 999px; padding: 8px 12px; font-size: 12px; font-weight: 600; color: #43556b; }
.setup-shell .setup-tenant svg { width: 16px; height: 16px; color: #27815f; flex-shrink: 0; }
.setup-shell .setup-page { width: min(100% - 48px, 780px); margin: 0 auto; padding: 32px 0 28px; }
.setup-shell .setup-intro { display: flex; justify-content: space-between; gap: 12px; align-items: end; margin-bottom: 22px; }
.setup-shell .setup-eyebrow { margin: 0 0 5px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .13em; color: var(--setup-accent); }
.setup-shell .setup-intro-title { margin: 0; font-size: clamp(18px, 2.5vw, 24px); font-weight: 700; letter-spacing: -.03em; line-height: 1.25; }
.setup-shell .setup-step-count { flex-shrink: 0; color: var(--setup-muted); font-size: 12px; font-weight: 500; padding-bottom: 2px; }
.setup-shell .setup-step-count strong { color: var(--setup-ink); }
.setup-shell .setup-stepper { margin: 0 0 20px; padding: 19px 20px 17px; border: 1px solid var(--setup-line); border-radius: 16px; background: #fff; }
.setup-shell .setup-step-list { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); list-style: none; margin: 0; padding: 0; }
.setup-shell .setup-step { position: relative; display: flex; flex-direction: column; justify-content: flex-start; align-items: center; gap: 9px; color: #8291a2; text-align: center; }
.setup-shell .setup-step:not(:first-child)::before { content: ''; position: absolute; top: 17px; left: -50%; width: 100%; height: 2px; background: #e2e8f0; }
.setup-shell .setup-step-done::before, .setup-shell .setup-step-current::before { background: #a4c9e3 !important; }
.setup-shell .setup-step-dot { width: 36px; height: 36px; display: grid; place-items: center; position: relative; z-index: 1; border: 1.5px solid #d8e1eb; background: #fff; border-radius: 50%; color: #71839a; font-size: 13px; font-weight: 650; }
.setup-shell .setup-step-current .setup-step-dot { color: #fff; background: var(--setup-accent); border-color: var(--setup-accent); box-shadow: 0 0 0 4px #e0eef9; }
.setup-shell .setup-step-done .setup-step-dot { color: var(--setup-accent); background: #eaf4fb; border-color: #b4d4e9; }
.setup-shell .setup-step-dot svg { width: 17px; height: 17px; }
.setup-shell .setup-step-label { font-size: 12px; font-weight: 600; line-height: 1.2; }
.setup-shell .setup-step-current .setup-step-label { color: var(--setup-ink); font-weight: 700; }
.setup-shell .setup-step-done .setup-step-label { color: #37698e; }
.setup-shell .setup-current-label { display: none; }
.setup-shell .setup-panel { background: #fff; border: 1px solid var(--setup-line); border-radius: 19px; box-shadow: 0 8px 26px #243b5308; overflow: hidden; }
.setup-shell .setup-panel-header { padding: 28px 34px 22px; border-bottom: 1px solid #ecf0f4; }
.setup-shell .setup-stage-icon { width: 43px; height: 43px; display: grid; place-items: center; border-radius: 12px; background: var(--setup-soft); color: var(--setup-accent); margin-bottom: 14px; }
.setup-shell .setup-heading { margin: 0; color: var(--setup-ink); font-size: clamp(23px, 3.1vw, 29px); font-weight: 700; letter-spacing: -.035em; line-height: 1.22; outline: none; }
.setup-shell .setup-description { color: var(--setup-muted); margin: 8px 0 0; max-width: 620px; font-size: 14px; line-height: 1.6; }
.setup-shell .setup-panel-content { padding: 26px 34px; }
.setup-shell .setup-panel-content fieldset { border: 0; padding: 0; margin: 0; width: 100%; min-width: 0; }
.setup-shell .setup-label { display: block; color: #33465c; font-size: 13.5px; font-weight: 600; line-height: 1.4; }
.setup-shell .setup-field {
  display: block; width: 100%; min-width: 0; min-height: 46px; margin-top: 8px;
  border: 1px solid #cfd9e3; border-radius: 10px; background: #fff; padding: 12px 13px;
  font: inherit; font-weight: 400; font-size: 14px; color: #172b45;
  transition: border-color .15s, box-shadow .15s;
}
.setup-shell .setup-field:focus { outline: none; border-color: #3a8ec1; box-shadow: 0 0 0 3px #e3f0fa; }
.setup-shell .setup-field::placeholder { color: #919fb0; }
.setup-shell .setup-field:disabled { background: #f8fafc; }
.setup-shell .setup-field[readonly] { background: #f1f5f9; color: #52647b; }
.setup-shell .setup-input-action { position: relative; }
.setup-shell .setup-input-action .setup-field { padding-right: 74px; }
.setup-shell .setup-reveal { position: absolute; right: 7px; top: 50%; transform: translateY(-50%); background: #f1f5f9; color: #42627d; border: 0; border-radius: 7px; padding: 8px 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
.setup-shell .setup-reveal:hover { background: #e6eff6; }
.setup-shell .setup-panel-footer { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 20px 34px; border-top: 1px solid #ecf0f4; background: #fcfdfe; }
.setup-shell .setup-primary, .setup-shell .setup-secondary { min-height: 46px; padding: 12px 19px; border: 1px solid transparent; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 650; line-height: 1.4; display: inline-flex; justify-content: center; align-items: center; gap: 9px; cursor: pointer; transition: background-color .15s, border-color .15s, box-shadow .15s; }
.setup-shell .setup-primary { background: var(--setup-accent); color: white; border-color: var(--setup-accent); box-shadow: 0 2px 5px #1469a124; min-width: 190px; }
.setup-shell .setup-primary:hover { background: #0e5688; border-color: #0e5688; box-shadow: 0 3px 8px #1469a138; }
.setup-shell .setup-primary svg, .setup-shell .setup-secondary svg { width: 17px; height: 17px; flex: 0 0 17px; }
.setup-shell .setup-secondary { background: #fff; color: #43556b; border-color: #d4dee8; padding-left: 13px; min-width: 100px; }
.setup-shell .setup-secondary:hover { background: #f1f5f9; border-color: #bdcad8; }
.setup-shell .setup-secondary-quiet { min-width: 0; background: transparent; color: #51677e; border: 0; padding: 8px 4px; font-size: 12px; }
.setup-shell .setup-secondary-quiet:hover { color: var(--setup-accent); background: transparent; text-decoration: underline; }
.setup-shell .setup-primary:disabled, .setup-shell .setup-secondary:disabled { opacity: .55; cursor: wait; }
.setup-shell .setup-primary:focus-visible, .setup-shell .setup-secondary:focus-visible, .setup-shell .setup-reveal:focus-visible, .setup-shell .setup-edit:focus-visible { outline: 3px solid #7dd3fc; outline-offset: 3px; }
.setup-shell .setup-footer-note { color: var(--setup-muted); font-size: 12px; }
.setup-shell .setup-choice { display: flex; align-items: center; gap: 11px; min-height: 49px; padding: 12px 14px; border: 1px solid #dce4ec; border-radius: 10px; color: #33465c; font-size: 14px; font-weight: 500; cursor: pointer; background: #fff; }
.setup-shell .setup-choice:hover { border-color: #92b1cc; }
.setup-shell .setup-choice-selected { border-color: #81b7d9; background: #f0f7fc; color: #175d8c; font-weight: 600; }
.setup-shell .setup-review-card { border: 1px solid #dce4ec; border-radius: 12px; padding: 17px; }
.setup-shell .setup-edit { color: var(--setup-accent); font-size: 12px; font-weight: 650; padding: 6px 11px; border: 1px solid #dce4ec; border-radius: 8px; cursor: pointer; }
.setup-shell .setup-edit:hover { background: #edf5fb; }
.setup-shell .setup-bottom-note { margin: 20px 0 0; text-align: center; color: #8290a0; font-size: 12px; }
@media (max-width: 600px) {
  .setup-shell .setup-topbar-inner { padding: 13px 16px; gap: 10px; }
  .setup-shell .setup-brand-logo { width: 34px; height: 34px; border-radius: 9px; }
  .setup-shell .setup-brand-name { font-size: 17px; }
  .setup-shell .setup-brand-subtitle { font-size: 10px; }
  .setup-shell .setup-tenant { max-width: 57%; padding: 7px 9px; font-size: 10.5px; }
  .setup-shell .setup-tenant svg { width: 13px; height: 13px; }
  .setup-shell .setup-page { width: calc(100% - 28px); padding: 22px 0; }
  .setup-shell .setup-intro { align-items: start; margin-bottom: 14px; }
  .setup-shell .setup-intro-title { max-width: 210px; }
  .setup-shell .setup-eyebrow { font-size: 10px; }
  .setup-shell .setup-step-count { padding-top: 1px; font-size: 11px; }
  .setup-shell .setup-stepper { padding: 13px 12px 11px; border-radius: 13px; margin-bottom: 12px; }
  .setup-shell .setup-step { gap: 0; }
  .setup-shell .setup-step:not(:first-child)::before { top: 14px; }
  .setup-shell .setup-step-dot { width: 30px; height: 30px; font-size: 12px; }
  .setup-shell .setup-step-current .setup-step-dot { box-shadow: 0 0 0 3px #e0eef9; }
  .setup-shell .setup-step-label { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }
  .setup-shell .setup-current-label { display: block; text-align: center; font-size: 12px; color: var(--setup-ink); font-weight: 650; margin: 9px 0 0; }
  .setup-shell .setup-panel { border-radius: 15px; }
  .setup-shell .setup-panel-header { padding: 20px 18px 17px; }
  .setup-shell .setup-stage-icon { width: 39px; height: 39px; border-radius: 10px; margin-bottom: 11px; }
  .setup-shell .setup-panel-content { padding: 20px 18px; }
  .setup-shell .setup-field { min-height: 47px; font-size: 16px; padding: 12px; }
  .setup-shell .setup-panel-footer { flex-direction: column-reverse; gap: 9px; padding: 16px 18px; }
  .setup-shell .setup-panel-footer .setup-primary, .setup-shell .setup-panel-footer .setup-secondary { min-width: 0; width: 100%; }
  .setup-shell .setup-panel-footer .setup-secondary-quiet { min-height: 38px; }
  .setup-shell .setup-review-card { padding: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .setup-shell .setup-field, .setup-shell .setup-primary, .setup-shell .setup-secondary { transition: none; }
}
</style>
