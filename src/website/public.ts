import { createApp } from 'vue'
import { apiUrl } from '@/apiOrigin'
import { showStartupLoading, showStartupError } from '@/startupLoading'
import ChurchSite from './ChurchSite.vue'
import { currentTenant } from '@/tenantBootstrap'
import { readPublicData, singlePage, visiblePages } from './site'

async function openWebsite() {
  document.body.style.margin = '0'
  const root = document.getElementById('app')!
  if (currentTenant()?.is_demo && !document.querySelector('meta[name=robots]')) {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex,nofollow'
    document.head.append(robots)
  }
  showStartupLoading(root)
  const base = apiUrl('/website-api/website')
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
    showStartupError(root, 'Website unavailable. Please try again later.', () => { void openWebsite() })
  }
}
void openWebsite()
