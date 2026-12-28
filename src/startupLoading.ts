import { tr } from '@/i18n'
import './assets/startupLoading.css'
import flockiLogo from '@/assets/flocki_logo.jpg'

const bar = (width: number) => `<span class="startup-bar" style="width:${width}%"></span>`
const card = () => `<div class="startup-card">${bar(48)}${bar(88)}${bar(65)}</div>`

function layoutFor(path: string) {
  if (/^\/web(?:\/|$)/.test(path)) return 'website'
  if (/^\/(?:login|signup|accept-invite|reset-password|forgot-password|roster-reply|unsubscribe)(?:\/|$)/.test(path)) return 'form'
  return 'workspace'
}

export function showStartupLoading(root: HTMLElement, path = window.location.pathname) {
  // Keep one loading state through tenant lookup, module import and session restore.
  if (root.querySelector('.startup-loading')) return
  const layout = layoutFor(path)
  const frame = document.createElement('div')
  frame.className = `startup-loading startup-loading--${layout}`
  frame.setAttribute('role', 'status')
  const brand = `<div class="startup-brand"><img src="${flockiLogo}" alt="" width="36" height="36"><span>Flocki</span></div>`
  const status = '<p class="startup-status"><span class="startup-spinner" aria-hidden="true"></span> Getting things ready…</p>'
  const content = layout === 'form'
    ? `<div class="startup-form startup-card" aria-hidden="true">${bar(45)}${bar(86)}<div class="startup-field"></div><div class="startup-field"></div><div class="startup-field startup-field--button"></div></div>`
    : layout === 'website'
      ? `<div class="startup-website-content" aria-hidden="true"><div class="startup-hero">${bar(40)}${bar(65)}${bar(35)}</div><div class="startup-grid">${card()}${card()}${card()}</div></div>`
      : `<div class="startup-workspace" aria-hidden="true"><div class="startup-sidebar">${[86, 65, 76, 56, 70, 62, 80].map(w => `<div class="startup-nav-row"><span class="startup-square"></span>${bar(w)}</div>`).join('')}</div><div class="startup-content"><div class="startup-heading">${bar(33)}${bar(51)}</div><div class="startup-grid">${card()}${card()}${card()}</div><div class="startup-card startup-list">${[78, 91, 65, 85].map(w => `<div class="startup-list-row"><span class="startup-circle"></span>${bar(w)}</div>`).join('')}</div></div></div>`
  frame.innerHTML = `<div class="startup-header">${brand}<div aria-hidden="true" class="startup-header-placeholder">${bar(100)}<span class="startup-circle"></span></div></div>${content}${status}`
  const loading = frame.querySelector('.startup-status')
  if (loading?.lastChild) loading.lastChild.textContent = ' ' + tr('Getting things ready…')
  root.replaceChildren(frame)
}

export function showStartupError(root: HTMLElement, message: string, retry: () => void) {
  const frame = document.createElement('div')
  frame.className = 'startup-loading startup-loading--error'
  const panel = document.createElement('div')
  panel.className = 'startup-error'
  const logo = document.createElement('img')
  logo.src = flockiLogo
  logo.alt = 'Flocki'
  const status = document.createElement('p')
  status.setAttribute('role', 'alert')
  status.textContent = tr(message)
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = tr('Try again')
  button.addEventListener('click', retry, { once: true })
  panel.append(logo, status, button)
  frame.append(panel)
  root.replaceChildren(frame)
}
