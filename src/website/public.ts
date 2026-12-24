import { createApp } from 'vue'
import { resolveApiBaseUrl } from '@/apiOrigin'
import { tenantApiBaseUrl } from '@/tenantRouting'
import ChurchSite from './ChurchSite.vue'
import { readPublicData, singlePage, visiblePages } from './site'

async function openWebsite() {
  document.body.style.margin = '0'
  const root = document.getElementById('app')!
  root.textContent = 'Loading website…'
  const base =
    (tenantApiBaseUrl(window.location) || import.meta.env.VITE_WEBSITE_API_BASE_URL || resolveApiBaseUrl() || '').replace(/\/$/, '') +
    '/website-api/website'
  const image = (id: number) => base + '/images/' + id
  try {
    const response = await fetch(base, { credentials: 'omit' })
    if (!response.ok) {
      if (response.status === 404) {
        root.textContent = 'This website is not published.'
        return
      }
      throw Error()
    }
    const data = readPublicData(await response.json())
    const site = data.site
    const slug = location.pathname.replace(/^\/web\/?/, '').replace(/\/$/, '') || 'home'
    const page = visiblePages(data).find((p) => p.slug === slug)
    if (page && singlePage(site) && slug !== 'home') {
      location.replace('/web#' + page.slug)
      return
    }
    if (!page) {
      const home = document.createElement('a')
      home.href = '/web'
      home.textContent = 'Return to ' + site.name
      root.replaceChildren('Page not found. ', home)
      return
    }
    document.title = slug === 'home' ? site.name : page.label + ' | ' + site.name
    const meta = document.createElement('meta')
    meta.name = 'description'
    meta.content = site.description || page.body.slice(0, 160)
    document.head.append(meta)
    if (site.logo) document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href = image(site.logo)
    createApp(ChurchSite, { data, slug, image }).mount(root)
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  } catch {
    root.textContent = 'Website unavailable. Please try again later.'
  }
}
void openWebsite()
