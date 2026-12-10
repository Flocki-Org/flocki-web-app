import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Occurrence } from '@/api/events'
import ServicePlanPrint from './ServicePlanPrint.vue'

const occurrence = {
  date: '2026-12-20', startTime: '09:30:00', endTime: '10:45:00', allDay: false, status: 'scheduled',
  location: { venue: 'Main hall', useChurchAddress: false, onlineUrl: 'https://example.test/private-meeting' },
} as Occurrence

describe('printed service plan', () => {
  it('puts the sermon before the running order and prints useful details without the meeting URL', () => {
    const preview = mount(ServicePlanPrint, { props: {
      title: 'Sunday Service', occurrence, status: 'final', serviceLeader: 'Morgan Lee', serviceTheme: 'Assurance',
      starts: ['9:30am', '9:35am', '9:39am'],
      items: [
        { itemType: 'song', songName: 'In Christ Alone', songKey: 'D', songDefaultKey: 'G', assignedGroupName: 'Worship team B', durationMinutes: 5 },
        { itemType: 'reading', scriptureReference: 'Romans 8:1–11', durationMinutes: 4, notes: 'Pause\nThen pray' },
        { itemType: 'sermon', title: 'No Condemnation', scriptureReference: 'Romans 8:1', personDisplayName: 'Sam Taylor', durationMinutes: 30 },
      ],
    } })
    expect(preview.get('section h2').text()).toBe('No Condemnation')
    expect(preview.get('section').text()).toContain('Romans 8:1')
    expect(preview.get('section').text()).toContain('Sam Taylor')
    expect(preview.get('header').text()).toContain('Main hall')
    expect(preview.get('header').text()).toContain('39 min')
    expect(preview.get('header').text()).toContain('Assurance')
    expect(preview.findAll('thead th').map(th => th.text())).toEqual(['Start', 'Item', 'Assigned to', 'Time'])
    expect(preview.get('tbody tr').text()).toContain('Key D')
    expect(preview.get('tbody tr').text()).toContain('Worship team B')
    expect(preview.get('.item-notes').element.textContent).toBe('Pause\nThen pray')
    expect(preview.text()).not.toContain('private-meeting')
  })
  it('uses row numbers for templates and omits the service-specific sermon summary', () => {
    const preview = mount(ServicePlanPrint, { props: {
      title: 'Communion template', isTemplate: true, status: 'draft', starts: [''],
      items: [{ itemType: 'sermon' }],
    } })
    expect(preview.get('th').text()).toBe('#')
    expect(preview.get('tbody td').text()).toBe('1')
    expect(preview.find('.sermon-summary').exists()).toBe(false)
    expect(preview.get('h1').text()).toBe('Communion template')
  })
  it('does not label unsaved edits as final but prioritises a cancellation', async () => {
    const preview = mount(ServicePlanPrint, { props: { title: 'Service', occurrence, status: 'final',
      unsaved: true, items: [], starts: [] } })
    expect(preview.text()).toContain('Working copy · unsaved changes')
    await preview.setProps({ occurrence: { ...occurrence, status: 'cancelled', cancelReason: 'Venue closed' } })
    expect(preview.text()).toContain('Cancelled service')
    expect(preview.text()).toContain('Venue closed')
    expect(preview.text()).toContain('No items have been added')
  })
})
