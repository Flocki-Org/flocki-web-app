import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import MemberAreaMap from './MemberAreaMap.vue'
import MemberPinMap from './MemberPinMap.vue'

it('keeps the correct pin index when searching and restores the full list', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const wrapper = mount(MemberPinMap, { props: {
    people: [{ names: ['A', 'B'], latitude: -26, longitude: 28 }],
    venues: [{ name: 'Hall', latitude: -25.9, longitude: 28.1 }],
  } })
  try {
    await wrapper.get('input').setValue('HALL')
    expect(wrapper.findAll('li')).toHaveLength(1)
    await wrapper.get('li button').trigger('click')
    expect(wrapper.get('.leaflet-popup-content').text()).toContain('Hall')
    await wrapper.get('input').setValue('unknown')
    expect(wrapper.get('[role=status]').text()).toContain('No matches')
    await wrapper.get('header button').trigger('click')
    expect(wrapper.findAll('li')).toHaveLength(2)
    expect(wrapper.find('.leaflet-popup-content').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})

it('replaces markers and clears stale search and popups without replacing the tile layer', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const wrapper = mount(MemberPinMap, { props: {
    people: [{ names: ['Old'], latitude: -26, longitude: 28 }],
    venues: [],
  } })
  try {
    const tiles = wrapper.get('.leaflet-tile-pane .leaflet-layer').element
    await wrapper.get('input').setValue('Old')
    await wrapper.get('li button').trigger('click')
    await wrapper.setProps({ people: [{ names: ['New'], latitude: -26, longitude: 28 }] })
    expect(wrapper.get('.leaflet-tile-pane .leaflet-layer').element).toBe(tiles)
    expect(wrapper.findAll('.leaflet-interactive')).toHaveLength(1)
    expect(wrapper.find('.leaflet-popup-content').exists()).toBe(false)
    expect(wrapper.get('input').element.value).toBe('')
    await wrapper.get('li button').trigger('click')
    expect(wrapper.get('.leaflet-popup-content').text()).toContain('New')
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})

it('replaces approximate areas in place and opens only current members', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const area = { south: -26, west: 28, precision: 'area' as const, members: ['Old'] }
  const wrapper = mount(MemberAreaMap, { props: { areas: [area] } })
  try {
    const tiles = wrapper.get('.leaflet-tile-pane .leaflet-layer').element
    await wrapper.get('li button').trigger('click')
    await wrapper.setProps({ areas: [{ ...area, members: ['New'] }] })
    expect(wrapper.get('.leaflet-tile-pane .leaflet-layer').element).toBe(tiles)
    expect(wrapper.findAll('.leaflet-interactive')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Old')
    await wrapper.get('li button').trigger('click')
    expect(wrapper.get('.leaflet-popup-content').text()).toContain('New')
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})
