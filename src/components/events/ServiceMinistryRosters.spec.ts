import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ServiceMinistryRosters from './ServiceMinistryRosters.vue'
import type { Plan } from '@/api/events'

const { requestCoverage } = vi.hoisted(() => ({ requestCoverage: vi.fn() }))
vi.mock('@/api/events', () => ({ eventsApi: { requestCoverage } }))

const plan = {
  occurrence: { key: '3:2027-01-10', date: '2027-01-10' },
  rosterCoverage: [
    { ministryId: 5, ministryKey: 'worship', name: 'Worship Team', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
      duties: [
        { label: 'Guitar', names: ['John Smith'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false },
        { label: 'Piano', names: ['Sarah Jones'], needed: 1, assigned: 1, confirmed: 0, optional: 0, needsCover: false },
        { label: 'Drums', names: ['James Wilson'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false },
      ] },
    { ministryId: 6, ministryKey: 'preaching', name: 'Preaching', state: 'rostered', requested: false, canRequest: false, canOpenRoster: true,
      duties: [{ label: 'Preacher', names: ['David Brown'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false }] },
    { ministryId: 8, ministryKey: 'corporate-bible-reading', name: 'Bible Reading', state: 'unassigned', requested: false, canRequest: true, canOpenRoster: false, duties: [] },
  ],
  rosterDuties: [
    { id: 1, personId: 11, personName: 'John Smith', label: 'Guitar', ministry: 'Worship Team', response: 'accepted', responseExpected: true },
    { id: 2, personId: 12, personName: 'Sarah Jones', label: 'Piano', ministry: 'Worship Team', responseExpected: true },
    { id: 3, personId: 13, personName: 'James Wilson', label: 'Drums', ministry: 'Worship Team', response: 'accepted', responseExpected: true },
    { id: 4, personId: 14, personName: 'David Brown', label: 'Preacher', ministry: 'Preaching', response: 'accepted', responseExpected: true },
  ],
} as unknown as Plan

const coveredPlan = {
  ...plan,
  rosterCoverage: plan.rosterCoverage!.map(entry => entry.ministryId === 8
    ? { ...entry, state: 'rostered', canRequest: false, canOpenRoster: true,
      duties: [{ label: 'Reader', names: ['Pat Reader'], needed: 1, assigned: 1, confirmed: 1, optional: 0, needsCover: false }] }
    : entry),
  rosterDuties: [
    ...plan.rosterDuties!.map(duty => ({ ...duty, response: 'accepted' })),
    { id: 5, personId: 15, personName: 'Pat Reader', label: 'Reader', note: 'Romans 8:1–11', ministry: 'Bible Reading', response: 'accepted', responseExpected: true },
  ],
} as unknown as Plan

const mountRosters = (current: Plan = plan, extras: Record<string, unknown> = {}) => mount(ServiceMinistryRosters, {
  props: {
    plan: current, seriesId: 3, date: '2027-01-10', items: [], readerConflicts: [], canEdit: true, saving: false, ...extras,
  },
  global: { stubs: { RouterLink: RouterLinkStub } },
})

const sectionOf = (view: ReturnType<typeof mountRosters>) => view.get('[aria-label="Ministry Rosters"]')
const ministryRows = (view: ReturnType<typeof mountRosters>) => sectionOf(view).findAll('ul details')

describe('Ministry Rosters', () => {
  it('shows coverage separately from replies, expands ministries that need attention, and keeps fully covered ministries collapsed', () => {
    const view = mountRosters()
    const section = sectionOf(view)
    expect(section.get('summary').text()).toContain('Ministry Rosters')
    expect(section.get('summary').text()).toContain('2 of 3 ministries covered')
    expect(section.get('summary').text()).toContain('Worship Team · Bible Reading')
    expect(section.attributes('open')).toBeDefined()
    expect(view.text()).toContain('3 assigned · 1 awaiting reply')
    expect(view.text()).toContain('Fully covered')
    expect(view.text()).toContain('David Brown · Preacher')
    expect(view.text()).toContain('No reader assigned')
    expect(view.text()).not.toContain('Ministry coverage')
    expect(view.text()).not.toContain('Ministry roster')
    const rows = ministryRows(view)
    expect(rows[0].attributes('open')).toBeDefined()
    expect(rows[1].attributes('open')).toBeUndefined()
    expect(rows[2].attributes('open')).toBeDefined()
    expect(view.getComponent(RouterLinkStub).props('to')).toMatchObject({ params: { id: 5 }, query: { start: '2027-01-10' } })
  })

  it('starts collapsed when every ministry is fully covered and no replies are outstanding', () => {
    const view = mountRosters(coveredPlan)
    const section = sectionOf(view)
    expect(section.attributes('open')).toBeUndefined()
    expect(section.get('summary').text()).toContain('Ministry Rosters')
    expect(section.get('summary').text()).toContain('3 of 3 ministries covered')
    expect(section.get('summary').text()).not.toContain('Worship Team')
    expect(section.get('summary').text()).not.toContain('Bible Reading')
    expect(view.text()).toContain('Romans 8:1–11')
  })

  it('requests cover for the unassigned ministry and keeps reader conflict actions', async () => {
    const updated = { ...plan, rosterCoverage: plan.rosterCoverage!.map(entry => entry.ministryId === 8 ? { ...entry, requested: true, canRequest: false } : entry) }
    requestCoverage.mockResolvedValueOnce(updated)
    const conflict = {
      item: { editorId: 21, itemType: 'corporate_reading', scriptureReference: 'John 1:1-14', personDisplayName: 'Guest' },
      match: { id: 44, personId: 9, personName: 'Pat Reader', label: 'Reader', ministry: 'Bible Reading' },
      assigned: 'Guest',
    }
    const view = mountRosters(plan, { readerConflicts: [conflict] })
    expect(view.text()).toContain('Guest is on the plan')
    expect(view.text()).toContain('Pat Reader is on the roster')
    await view.get('button').trigger('click')
    expect(view.emitted('use-rostered-reader')?.[0]).toEqual([{ item: conflict.item, dutyId: 44 }])
    await view.findAll('button').find(button => button.text() === 'Request cover')!.trigger('click')
    await flushPromises()
    expect(requestCoverage).toHaveBeenCalledWith(3, '2027-01-10', 8)
    expect(view.emitted('updated')?.[0]).toEqual([updated])
  })
})
