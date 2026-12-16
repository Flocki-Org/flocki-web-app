import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChurchSite from './ChurchSite.vue'
import { preview, readPublicData, type Data, type Draft } from './site'

const listing = (title: string, day: string, kind: 'services' | 'events') => ({
  kind,
  title,
  day,
  time: '09:00',
  details: '',
  link: null,
  image: null,
})

function fixture(): Data {
  return {
    site: {
      name: 'CityChurch',
      description: '',
      theme: 'Grace',
      primary: '#ffffff',
      accent: '#000000',
      font: 'Theme',
      address: 'Midrand',
      phone: '',
      email: '',
      social: [],
      logo: null,
      pages: ['home', 'visit', 'events'].map((slug) => ({
        slug,
        label: slug,
        enabled: true,
        heading: '',
        body: '',
        image: null,
        alt: '',
        link: null,
        button: '',
      })),
    },
    services: [
      listing('Next Sunday Service', '2027-01-03', 'services'),
      listing('Following Sunday Service', '2027-01-10', 'services'),
    ],
    regularServices: [
      {
        title: 'Sunday worship',
        dayLabel: 'Sunday',
        startTime: '09:00',
        endTime: '10:30',
        details: 'Everyone is welcome.',
        link: null,
      },
    ],
    events: [listing('Coffee morning', '2027-01-04', 'events'), listing('Picnic', '2027-01-08', 'events')],
    sermons: [],
  }
}

it('shows weekly hours and directions on Visit, with dates on Home and Events only', () => {
  const view = mount(ChurchSite, { props: { data: fixture(), slug: 'home', image: () => '' } })
  expect(view.get('#home .next').text()).toContain('Next Sunday Service')
  expect(view.findAll('#visit article')).toHaveLength(1)
  expect(view.get('#visit article').text()).toContain('Sunday · 09:00–10:30')
  expect(view.get('#visit article').text()).toContain('Everyone is welcome.')
  expect(view.get('#visit').text()).not.toMatch(/Next Sunday Service|Following Sunday Service|Coffee morning/)
  expect(view.get('#visit .directions').attributes('href')).toContain('query=Midrand')
  expect(view.get('#visit .directions svg').attributes('aria-hidden')).toBe('true')
  expect(view.findAll('#events article')).toHaveLength(2)
})

it('keeps directions without inventing regular hours for a dated service', () => {
  const data = fixture()
  data.regularServices = []
  const view = mount(ChurchSite, { props: { data, slug: 'home', image: () => '' } })
  expect(view.get('#home .next').text()).toContain('Next Sunday Service')
  expect(view.find('#visit article').exists()).toBe(false)
  expect(view.get('#visit .directions').text()).toBe('Midrand')
})

it('previews only selected recurring services and respects Visit visibility', () => {
  const d: Draft = {
    ...fixture().site,
    mode: 'hosted',
    external: null,
    eventWindowMonths: 1,
    messages: [],
    listings: [{ ...listing('Public wording', '', 'services'), kind: 'services', source: 2 }],
  }
  const options = [
    { source: 1, dayLabel: 'Friday', startTime: '16:00', endTime: '17:00' },
    { source: 2, dayLabel: 'Sunday', startTime: '09:00', endTime: '10:30' },
  ]
  expect(preview(d, [], [], options).regularServices).toEqual([
    {
      title: 'Public wording',
      details: '',
      link: null,
      dayLabel: 'Sunday',
      startTime: '09:00',
      endTime: '10:30',
    },
  ])
  d.pages.find((p) => p.slug === 'visit')!.enabled = false
  expect(preview(d, [], [], options).regularServices).toEqual([])
})

it('maps the public schedule and does not fabricate a missing finish time', () => {
  const data = readPublicData({
    ...fixture(),
    regular_services: [
      {
        title: 'Morning worship',
        details: '',
        link: null,
        day_label: 'Sunday',
        start_time: '09:00',
        end_time: null,
      },
    ],
  })
  const view = mount(ChurchSite, { props: { data, slug: 'home', image: () => '' } })
  expect(view.get('#visit article small').text()).toBe('Sunday · 09:00')
})
