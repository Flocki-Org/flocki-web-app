import { tr } from '@/i18n'
import { setLanguage } from '@/i18n'
import { monitorVueApp } from '@/monitoring'
import { createApp } from 'vue'
import { apiUrl } from '@/apiOrigin'
import { showStartupLoading, showStartupError } from '@/startupLoading'
import ChurchSite from './ChurchSite.vue'
import { applyPublicRobotsPolicy } from './publicRobots'
import { readPublicData, singlePage, visiblePages } from './site'

async function openWebsite() {
  document.body.style.margin = '0'
  const root = document.getElementById('app')!
  showStartupLoading(root)
  const base = apiUrl('/website-api/website')
  const image = (id: number) => base + '/images/' + id
  try {
    const response = await fetch(base, { credentials: 'omit' })
    if (!response.ok) {
      if (response.status === 404) {
        applyPublicRobotsPolicy(undefined)
        root.textContent = tr('This website is not published.')
        return
      }
      throw Error()
    }
    const wire = await response.json()
    await setLanguage(wire.default_locale)
    applyPublicRobotsPolicy(wire.is_demo)
    const data = readPublicData(wire)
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
      home.textContent = tr('Return to {site}', { site: site.name })
      root.replaceChildren(tr('Page not found.') + ' ', home)
      return
    }
    document.title = slug === 'home' ? site.name : page.label + ' | ' + site.name
    const meta = document.createElement('meta')
    meta.name = 'description'
    meta.content = site.description || page.body.slice(0, 160)
    document.head.append(meta)
    if (site.logo) document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href = image(site.logo)
    monitorVueApp(createApp(ChurchSite, { data, slug, image })).mount(root)
    document.getElementById(location.hash.slice(1))?.scrollIntoView()
  } catch {
    applyPublicRobotsPolicy(undefined)
    showStartupError(root, tr('Website unavailable. Please try again later.'), () => { void openWebsite() })
  }
}
export function mountPublicWebsite() { void openWebsite() }
