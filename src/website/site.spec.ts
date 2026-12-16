import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChurchSite from './ChurchSite.vue'
import { href, ink, preview, youtube, type Draft } from './site'

function draft(): Draft {
  return {
    name: 'Chapel',
    description: '',
    mode: 'hosted',
    external: null,
    theme: 'Grace',
    font: 'Theme',
    primary: '#ffffff',
    accent: '#000000',
    logo: null,
    address: 'Main Road',
    phone: '',
    email: '',
    social: [],
    messages: [],
    listings: [],
    pages: ['home', 'visit', 'events', 'contact'].map((slug) => ({
      slug,
      enabled: slug !== 'contact',
      label: slug,
      heading: '',
      body: '',
      image: null,
      alt: '',
      link: null,
      button: '',
    })),
  }
}

it('renders one page with anchors and hides empty and disabled sections', () => {
  const data = preview(draft(), [])
  const view = mount(ChurchSite, { props: { data, slug: 'home', image: () => '' } })
  expect(view.get('nav a[href="#visit"]').text()).toBe('visit')
  expect(view.find('#visit').text()).toContain('Main Road')
  expect(view.find('#events').exists()).toBe(false)
  expect(view.find('#contact').exists()).toBe(false)
})
it.each(['Foundation', 'Gather'] as const)('renders distinct %s page links', (theme) => {
  const site = draft()
  site.theme = theme
  const view = mount(ChurchSite, { props: { data: preview(site, []), slug: 'visit', image: () => '' } })
  expect(view.find('nav a[href="/web/visit"]').exists()).toBe(true)
  expect(view.find('#home').exists()).toBe(false)
  expect(view.find('#visit').exists()).toBe(true)
})
it('previews opted in dates and omits hidden feeds', () => {
  const site = draft()
  site.listings.push({ source: 1, kind: 'services', title: 'Morning', details: '', link: null, image: null })
  const dates = [1, 2].map((source) => ({ source, day: '2027-01-03', time: '09:00' }))
  expect(preview(site, dates).services).toHaveLength(1)
  site.pages[1].enabled = false
  expect(preview(site, dates).services).toHaveLength(0)
})
it('keeps unsafe links and non-YouTube hosts out of embeds', () => {
  expect(href('javascript:alert(1)')).toBeUndefined()
  expect(youtube('https://youtube.com.example.org/watch?v=12345678901')).toBeUndefined()
  expect(youtube('https://youtu.be/12345678901')).toBe('https://www.youtube-nocookie.com/embed/12345678901')
  expect(ink('#174d42')).toBe('#fff')
})
