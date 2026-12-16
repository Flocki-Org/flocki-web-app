import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChurchSite from './ChurchSite.vue'
import { href, ink, menuState, preview, readPublicData, youtube, type Draft } from './site'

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
    eventWindowMonths: 1,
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
  const view = mount(ChurchSite, {
    props: { data, slug: 'home', image: () => '' },
  })
  expect(view.get('nav a[href="#visit"]').text()).toBe('visit')
  expect(view.find('#visit').text()).toContain('Main Road')
  expect(view.find('#events').exists()).toBe(false)
  expect(view.find('#contact').exists()).toBe(false)
})
it.each(['Foundation', 'Gather'] as const)('renders distinct %s page links', (theme) => {
  const site = draft()
  site.theme = theme
  const view = mount(ChurchSite, {
    props: { data: preview(site, []), slug: 'visit', image: () => '' },
  })
  expect(view.find('nav a[href="/web/visit"]').exists()).toBe(true)
  expect(view.find('#home').exists()).toBe(false)
  expect(view.find('#visit').exists()).toBe(true)
})
it('previews opted in dates and omits hidden feeds', () => {
  const site = draft()
  site.listings.push({
    source: 1,
    kind: 'services',
    title: 'Morning',
    details: '',
    link: null,
    image: null,
  })
  const dates = [1, 2].map((source) => ({
    source,
    day: '2027-01-03',
    time: '09:00',
  }))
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

it('previews the selected window and renders every eligible event', () => {
  const site = draft()
  const events = Array.from({ length: 34 }, (_, i) => ({
    kind: 'events' as const,
    title: 'Meeting ' + i,
    day: '2027-02-01',
    time: '10:00',
    image: null,
    link: null,
    details: '',
    minimumMonths: i === 33 ? 0 : i === 32 ? 3 : 1,
  }))
  const data = preview(site, [], events)
  const view = mount(ChurchSite, {
    props: { data, slug: 'home', image: () => '' },
  })
  expect(view.findAll('#events article')).toHaveLength(33)
  expect(view.get('#events').text()).toContain('Meeting 33')
  expect(view.get('#events').text()).not.toContain('Meeting 32')
  site.eventWindowMonths = 3
  expect(preview(site, [], events).events).toHaveLength(34)
  site.pages[2].enabled = false
  expect(preview(site, [], events).events).toHaveLength(0)
})

it.each(['Grace', 'Foundation', 'Gather'] as const)(
  'renders a panoramic header in %s without changing the page structure',
  (theme) => {
    const site = draft()
    site.theme = theme
    site.layout = 'pages'
    site.heroStyle = 'panoramic'
    site.pages[0].image = 17
    site.pages[0].alt = 'The church building'
    const view = mount(ChurchSite, {
      props: {
        data: preview(site, []),
        slug: 'home',
        image: () => '/header.webp',
      },
    })
    expect(view.get('#home .panorama img').attributes()).toMatchObject({
      src: '/header.webp',
      alt: 'The church building',
    })
    expect(view.get('nav a[href="/web/visit"]').text()).toBe('visit')
    expect(view.find('#visit').exists()).toBe(false)
  },
)

it('keeps an out-of-menu page accessible with an explicit one-page layout', () => {
  const site = draft()
  site.theme = 'Foundation'
  site.layout = 'single'
  site.pages[1].showInMenu = false
  const view = mount(ChurchSite, {
    props: { data: preview(site, []), slug: 'home', image: () => '' },
  })
  expect(view.find('nav a[href="#visit"]').exists()).toBe(false)
  expect(view.get('main a[href="#visit"]').text()).toContain('Plan your visit')
  expect(view.get('#visit').text()).toContain('Main Road')
})

it('distinguishes hidden pages, empty feeds and public pages omitted from the menu', () => {
  const site = draft()
  const data = preview(site, [])
  expect(site.pages.map((p) => menuState(p, data))).toEqual(['In menu', 'In menu', 'Needs content', 'Hidden'])
  site.pages[1].showInMenu = false
  expect(menuState(site.pages[1], data)).toBe('Not in menu')
})

it('converts public API keys and retains an explicit false menu setting', () => {
  const data = preview(draft(), [])
  const live = readPublicData({
    ...data,
    site: {
      ...data.site,
      hero_style: 'panoramic',
      pages: data.site.pages.map((page) => ({ ...page, show_in_menu: page.slug !== 'visit' })),
    },
  })
  expect(live.site.heroStyle).toBe('panoramic')
  expect(live.site.pages[1].showInMenu).toBe(false)
})
