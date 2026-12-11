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
import { installBrowserRenewal } from '@/browserSession'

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
const app = createApp(App)

app.config.globalProperties.$filters = filters
app.use(pinia)
app.provide('axios', axios)
app.use(auth)
installBrowserRenewal(axios, auth)
axios.interceptors.response.use(undefined, error => {
  const url = error.config?.url?.replace(/^\//, '')
  if (error.response?.status === 403 && url && url !== 'auth/me') void refreshAccessIdentity(true)
  if (error.response?.status === 401 && auth.token() && url !== 'auth/web-login' && url !== 'auth/accept-invite') {
    setAccessIdentity(null)
    void auth.logout({ makeRequest: false, redirect: { name: 'login' } })
  }
  return Promise.reject(error)
})
app.use(router)
app.component(Skeletor.name, Skeletor)
app.mount('#app')
