import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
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
