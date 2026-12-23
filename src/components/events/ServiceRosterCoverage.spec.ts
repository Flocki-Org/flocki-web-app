import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ServiceRosterCoverage from './ServiceRosterCoverage.vue'
import type { Plan } from '@/api/events'

const { requestCoverage } = vi.hoisted(() => ({ requestCoverage: vi.fn() }))
vi.mock('@/api/events', () => ({ eventsApi: { requestCoverage } }))

const plan = {
  occurrence: { key: '3:2027-01-10', date: '2027-01-10' },
  rosterCoverage: [
    { ministryId: 5, ministryKey: 'worship', name: 'Worship', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
      duties: [{label:'Piano',names:['Alex'],needed:1,assigned:1,confirmed:0,optional:1,needsCover:false}] },
    { ministryId: 6, ministryKey: 'preaching', name: 'Preaching', state: 'unassigned', requested: false, canRequest: true, canOpenRoster: false, duties: [] },
    { ministryId: 7, name: 'Hospitality', state: 'not_required', requested: false, canRequest: false, canOpenRoster: false, duties: [] },
  ]
} as unknown as Plan

describe('Service roster coverage', () => {
  it('requests only the selected missing ministry and displays the published roster and optional replies', async () => {
    const updated = {...plan, rosterCoverage: plan.rosterCoverage!.map(entry => entry.ministryId === 6 ? {...entry, requested:true, canRequest:false} : entry)}
    requestCoverage.mockResolvedValueOnce(updated)
    const view = mount(ServiceRosterCoverage, { props: { plan, seriesId:3, date:'2027-01-10' }, global:{stubs:{RouterLink:RouterLinkStub}} })
    expect(view.text()).toContain('Piano: Alex')
    expect(view.text()).toContain('Reply optional')
    expect(view.text()).toContain('Not required')
    expect(view.findAll('button')).toHaveLength(1)
    expect(view.getComponent(RouterLinkStub).props('to')).toMatchObject({params:{id:5},query:{start:'2027-01-10'}})
    await view.get('button').trigger('click')
    await flushPromises()
    expect(requestCoverage).toHaveBeenCalledWith(3,'2027-01-10',6)
    expect(view.emitted('updated')?.[0]).toEqual([updated])
    await view.setProps({plan:updated})
    expect(view.text()).toContain('Coverage requested')
    expect(view.find('button').exists()).toBe(false)
  })
})
