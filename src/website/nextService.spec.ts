import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChurchSite from './ChurchSite.vue'
import type { Data } from './site'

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
    events: [listing('Coffee morning', '2027-01-04', 'events'), listing('Picnic', '2027-01-08', 'events')],
    sermons: [],
  }
}

it('shows the same single next service on Home and Visit without trimming Events', () => {
  const view = mount(ChurchSite, { props: { data: fixture(), slug: 'home', image: () => '' } })
  expect(view.get('#home .next').text()).toContain('Next Sunday Service')
  const cards = view.findAll('#visit article')
  expect(cards).toHaveLength(1)
  expect(cards[0].text()).toContain('Next Sunday Service')
  expect(cards[0].text()).toContain('09:00')
  expect(view.get('#visit').text()).not.toContain('Following Sunday Service')
  expect(view.findAll('#events article')).toHaveLength(2)
})

it('keeps Visit directions when there is no upcoming service', () => {
  const data = fixture()
  data.services = []
  const view = mount(ChurchSite, { props: { data, slug: 'home', image: () => '' } })
  expect(view.find('#home .next').exists()).toBe(false)
  expect(view.find('#visit article').exists()).toBe(false)
  expect(view.get('#visit .address a').text()).toBe('Midrand')
})
