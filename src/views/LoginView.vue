<script setup lang="ts">
import { tr } from '@/i18n'
import LanguageChoice from '@/i18n/LanguageChoice.vue'
import { language, chooseLoginLanguage } from '@/i18n'
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue'
import { useAuth } from '@websanova/vue-auth'
import { useRoute } from 'vue-router'
import { browserLoginUrl, cookieSessionAvailable } from '@/browserSession'
import Button from '@/components/Forms/Button.vue'
import Label from '@/components/Forms/Label.vue'
import Input from '@/components/Forms/Input.vue'
import { churchLogo } from '@/churchLogo'
import flockiLogo from '@/assets/flocki_logo.jpg'

const auth = useAuth()
const route = useRoute()
const logoSrc = ref(churchLogo.value)
const useFallbackLogo = () => {
  logoSrc.value = flockiLogo
}

const isLoggingIn = ref(false)
const error = ref('')
const trustedDevice = ref(false)
const cookieReady = ref(false)
const routeCheck = new AbortController()
let availability: Promise<boolean> | undefined
let routeTimer: number | undefined
function findBrowserSessionRoute() {
  if (!availability) {
    routeTimer = window.setTimeout(() => routeCheck.abort(), 65_000)
    availability = cookieSessionAvailable(routeCheck.signal).then(ready => {
      cookieReady.value = ready
      return ready
    }).finally(() => window.clearTimeout(routeTimer))
  }
  return availability
}
onMounted(() => { void findBrowserSessionRoute() })
onBeforeUnmount(() => routeCheck.abort())
const credentials = reactive({
  email: '',
  password: ''
})

const login = async () => {
  if (!isLoggingIn.value) {
    isLoggingIn.value = true
    error.value = ''
    await findBrowserSessionRoute()

    const params = new URLSearchParams({
      username: credentials.email,
      password: credentials.password,
      trusted_device: String(cookieReady.value && trustedDevice.value)
    });

    auth
      .login({
        url: cookieReady.value ? browserLoginUrl : 'auth/web-login',
        redirect: route.redirectedFrom?.name === 'my-assignments' ? '/my-assignments' : '/',
        data: params.toString(),
        // The published LoginOptions type omits headers. The axios driver still forwards them.
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(cookieReady.value ? { 'X-Flocki-Browser': '1' } : {})
        }
      } as Parameters<typeof auth.login>[0])
      .catch((err) => {
        console.log('Login failed');

        if ([401, 422].includes(err.response?.status)) {
          error.value = tr('Incorrect email or password.');
        } else if (err.response?.status === 403) {
          error.value = err.response.data.detail;
        } else {
          error.value = tr('Couldn\'t sign in. Please try again.');
        }

        isLoggingIn.value = false;
      })
  }
}
</script>

<template>  
  <div class="flex min-h-full flex-col lg:flex-row">
    <div class="flex w-full flex-col p-5 sm:p-8 lg:w-2/5">
      <div class="logo flex items-center justify-between gap-2">
        <router-link class="inline-flex items-center gap-2.5 no-underline" to="/">
          <img class="h-10 w-10 rounded-md object-cover transition-opacity hover:opacity-80" :src="logoSrc" alt="Flocki" @error="useFallbackLogo">
          <span class="text-lg font-semibold tracking-tight text-gray-900">Flocki</span>
        </router-link>
        <LanguageChoice :model-value="language" @update:model-value="chooseLoginLanguage" />
      </div>
      <div class="mx-auto w-full max-w-md flex-1">
        <h1 class="mt-10 text-center sm:mt-16 lg:mt-20">{{ tr('Sign in') }}</h1>
        <p class="mt-2 text-center text-sm text-gray-500">{{ tr('Welcome back to your church workspace.') }}</p>

        <div class="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" :class="{ hidden: !error }">{{ error }}</div>
        <form class="mt-8 w-full" @submit.prevent="login">
          <div class="mb-4">
            <Label class="pl-3" for-id="email">{{ tr('Email') }}</Label>
            <Input id="email" type="email" :placeholder="tr('Your email address')" v-model="credentials.email"></Input>
          </div>
          <div class="mb-6">
            <Label class="pl-3" for-id="password">{{ tr('Password') }}</Label>
            <Input id="password" type="password" :placeholder="tr('Your password')" v-model="credentials.password"></Input>
          </div>
          <label v-if="cookieReady" class="mb-6 flex items-start gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm">
            <input v-model="trustedDevice" type="checkbox" class="mt-0.5 h-4 w-4 accent-sky-700" aria-labelledby="trusted-device-label" aria-describedby="trusted-device-help">
            <span>
              <span id="trusted-device-label" class="block font-medium text-gray-900">{{ tr('Keep me signed in') }}</span>
              <span id="trusted-device-help" class="mt-0.5 block text-xs text-gray-600">{{ tr('Only choose this on a device you trust.') }}</span>
            </span>
          </label>
          <div>
            <Button class="w-full justify-center" type="submit" :show-loader="isLoggingIn">{{ tr('Sign in') }}</Button>
          </div>
        </form>
        <div class="mt-10 text-center sm:mt-12">
          {{ tr('Need access? Ask your church administrator for an invitation.') }}
        </div>
      </div>
    </div>
    <div
      class="hidden min-h-48 flex-1 bg-cover bg-no-repeat bg-[url('@/assets/signin-background.jpg')] sm:min-h-64 lg:block lg:w-3/5 lg:min-h-full"
      role="presentation"
      aria-hidden="true"
    ></div>
  </div>
</template>
