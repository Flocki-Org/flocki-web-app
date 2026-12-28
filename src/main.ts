import { tr } from '@/i18n'
import { monitorVueApp } from './monitoring'
import { refreshAccessIdentity, setAccessIdentity, type AccessIdentity } from '@/accessSession'
import { createAuth } from '@websanova/vue-auth'
import driverHttpAxios from '@websanova/vue-auth/dist/drivers/http/axios.1.x.esm.js'
import driverOAuth2Google from '@websanova/vue-auth/dist/drivers/oauth2/google.esm.js'
import driverRouterVueRouter from '@websanova/vue-auth/dist/drivers/router/vue-router.2.x.esm.js'
import { createPinia } from 'pinia'
import { createORM } from 'pinia-orm'
import { createApp } from 'vue'
import { Skeletor } from 'vue-skeletor'
import { axios } from './axios'
import App from './App.vue'
import driverAuthBearer from '@/drivers/auth/bearer.js'
import router from './router'
import { filters } from '@/utils/dates'
import { apiPath } from '@/apiOrigin'
import { installBrowserRenewal } from '@/browserSession'
import { clearProfileAvatarCache } from '@/profileAvatarCache'
import { showStartupLoading, showStartupError } from './startupLoading'

import '@/assets/base.css'
import 'vue-skeletor/dist/vue-skeletor.css'

const auth = createAuth({
  plugins: {
    http: axios,
    router: router,
  },
  drivers: {
    http: driverHttpAxios,
    auth: driverAuthBearer,
    router: driverRouterVueRouter,
    oauth2: {
      google: driverOAuth2Google,
    },
  },
  options: {
    loginData: {
      url: 'auth/web-login',
    },
    fetchData: {
      url: 'auth/me',
    },
    parseUserData(data: unknown) {
      const identity = data as AccessIdentity
      setAccessIdentity(identity?.user ? identity : null)
      return identity?.user ?? {}
    },
    refreshData: {
      enabled: false,
    },
  },
})

const pinia = createPinia().use(createORM())
const app = monitorVueApp(createApp(App))

app.config.globalProperties.$filters = filters
app.use(pinia)
app.provide('axios', axios)
app.use(auth)
const restoreBrowserSession = installBrowserRenewal(axios, auth)
axios.interceptors.response.use(undefined, error => {
  const url = error.config?.url ? apiPath(error.config.url) : ''
  if (error.response?.status === 403 && url && url !== '/auth/me') void refreshAccessIdentity(true)
  if (error.response?.status === 401 && auth.token() && url === '/auth/me') {
    setAccessIdentity(null)
    void auth.logout({ makeRequest: false, redirect: { name: 'login' } })
  }
  return Promise.reject(error)
})
async function startApp() {
  const root = document.getElementById('app')!
  showStartupLoading(root)
  try {
    await restoreBrowserSession()
    if (!auth.token()) clearProfileAvatarCache()
  } catch {
    showStartupError(root, tr('Couldn’t reconnect. Check your connection and try again.'), () => { void startApp() })
    return
  }
  app.use(router)
  app.component(Skeletor.name, Skeletor)
  app.mount(root)
}

void startApp()
