import { beforeEach, describe, expect, it, vi } from 'vitest'
import { showStartupError, showStartupLoading } from './startupLoading'

let root: HTMLElement
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  root = document.getElementById('app')!
})

describe('startup skeleton', () => {
  it.each([['/', 'workspace'], ['/services/12', 'workspace'], ['/login', 'form'], ['/roster-reply', 'form'], ['/web', 'website'], ['/web/events', 'website']])(
    'shows the appropriate layout at %s', (path, layout) => {
      showStartupLoading(root, path)
      expect(root.querySelector(`.startup-loading--${layout}`)).not.toBeNull()
      expect(root.querySelector('[role="status"]')?.textContent).toContain('Getting things ready')
    },
  )
  it('keeps the same element during session restoration', () => {
    showStartupLoading(root, '/')
    const loader = root.firstChild
    showStartupLoading(root, '/')
    expect(root.firstChild).toBe(loader)
  })
  it('replaces the animation with an error and one-shot retry', () => {
    const retry = vi.fn()
    showStartupLoading(root, '/')
    showStartupError(root, 'Connection failed', retry)
    expect(root.querySelector('.startup-spinner')).toBeNull()
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Connection failed')
    const button = root.querySelector('button')!
    button.click()
    button.click()
    expect(retry).toHaveBeenCalledOnce()
  })
})
