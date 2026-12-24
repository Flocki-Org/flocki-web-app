import { mount, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { Duty, RosterService } from '@/api/rosters'
import QuickRosterEntry from './QuickRosterEntry.vue'

const service = (originalDate: string, date = originalDate, status = 'scheduled'): RosterService =>
  ({ seriesId: 7, originalDate, date, status, title: 'Sunday service', time: '09:30' })
const assignment = (originalDate: string, overrides: Partial<Duty> = {}): Duty => ({
  id: 41, departmentId: 2, revision: 1, state: 'published', assigneeName: 'Existing volunteer',
  label: 'Welcome', serviceSeriesId: 7, serviceOriginalDate: originalDate,
  dutyDate: null, startTime: null, personId: 41, groupId: null, planItemKind: null, ...overrides,
})
const entry = (overrides: Partial<InstanceType<typeof QuickRosterEntry>['$props']> = {}) =>
  mount(QuickRosterEntry, { props: {
    ministryName: 'Hospitality', ministryType: 'hospitality', start: '2026-12-15',
    people: [{ id: 9, name: 'Casey Smith' }, { id: 10, name: 'Shared Name' }],
    teams: [{ id: 9, name: 'Welcome Team' }, { id: 12, name: 'Shared Name' }],
    services: [], slots: [], saving: false, error: '', ...overrides,
  } })
const rows = (wrapper: VueWrapper) => wrapper.findAll<HTMLSelectElement>('select[aria-label^="Assignment for "]')
const action = (wrapper: VueWrapper, text: string) => {
  const button = wrapper.findAll('button').find(candidate => candidate.text() === text)
  if (!button) throw new Error('Could not find button: ' + text)
  return button
}

describe('Quick roster entry', () => {
  it('skips occupied and cancelled services and puts the selected team on the moved service’s original date', async () => {
    const view = entry({
      services: [service('2026-12-20'), service('2026-12-27', '2026-12-28'),
        service('2027-01-03', '2027-01-03', 'cancelled'), service('2027-01-10')],
      slots: [assignment('2026-12-20')],
    })
    expect(view.text()).toContain('Existing volunteer · Published')
    expect(rows(view)).toHaveLength(2)
    await view.get('textarea').setValue('  welcome  TEAM  \r\nCasey Smith')
    await action(view, 'Fill matching names').trigger('click')
    await action(view, 'Save as drafts').trigger('click')
    expect(view.emitted('save')).toEqual([[[{
      label: 'Hospitality', serviceSeriesId: 7, serviceOriginalDate: '2026-12-27',
      dutyDate: null, startTime: null, personId: null, groupId: 9, planItemKind: null,
    }, {
      label: 'Hospitality', serviceSeriesId: 7, serviceOriginalDate: '2027-01-10',
      dutyDate: null, startTime: null, personId: 9, groupId: null, planItemKind: null,
    }]]])
  })

  it('flags an ambiguous name, keeps a manually selected row, and drops an assignment if the date becomes occupied', async () => {
    const view = entry({ services: [service('2026-12-20'), service('2026-12-27'), service('2027-01-03')] })
    await rows(view)[0].setValue('team:9')
    await view.get('textarea').setValue('Casey Smith\nShared Name\nCasey Smith')
    await action(view, 'Fill matching names').trigger('click')
    expect(view.get('[role="status"]').text()).toMatch(/already selected.*Shared Name/)
    expect(rows(view).map(select => select.element.value)).toEqual(['team:9', '', 'person:9'])
    await view.setProps({ slots: [assignment('2026-12-20')] })
    await action(view, 'Save as drafts').trigger('click')
    expect(view.emitted('save')).toEqual([[[expect.objectContaining({ serviceOriginalDate: '2027-01-03', personId: 9, groupId: null })]]])
  })

  it('generates 13 standalone weekly dates across a year boundary, with no service link and the chosen time', async () => {
    const view = entry({ start: '2026-12-29', services: [service('2027-01-03')] })
    await action(view, 'Standalone weekly duties').trigger('click')
    await view.get('select').setValue('4')
    await view.get('input[maxlength]').setValue(' Set up refreshments ')
    await view.get('input[type=time]').setValue('18:00')
    expect(rows(view)).toHaveLength(13)
    await rows(view)[0].setValue('team:9')
    await rows(view)[12].setValue('person:9')
    await action(view, 'Save as drafts').trigger('click')
    expect(view.emitted('save')).toEqual([[[{
      label: 'Set up refreshments', startTime: '18:00', dutyDate: '2026-12-31',
      serviceSeriesId: null, serviceOriginalDate: null, personId: null, groupId: 9, planItemKind: null,
    }, {
      label: 'Set up refreshments', startTime: '18:00', dutyDate: '2027-03-25',
      serviceSeriesId: null, serviceOriginalDate: null, personId: 9, groupId: null, planItemKind: null,
    }]]])
  })

  it('only offers individuals for Corporate Bible Reading and does not treat an unrelated duty as a rostered reader', async () => {
    const view = entry({ ministryName: 'Bible Readers', ministryType: 'corporate-bible-reading',
      services: [service('2026-12-20'), service('2026-12-27')],
      slots: [assignment('2026-12-20'), assignment('2026-12-27', { id: 42, planItemKind: 'reading' })],
    })
    expect(rows(view)).toHaveLength(1)
    expect(rows(view)[0].find('optgroup[label="Teams"]').exists()).toBe(false)
    await rows(view)[0].setValue('person:9')
    await action(view, 'Save as drafts').trigger('click')
    expect(view.emitted('save')).toEqual([[[expect.objectContaining({
      label: 'Corporate Scripture reading', serviceOriginalDate: '2026-12-20', personId: 9, groupId: null,
    })]]])
  })
})

it('restricts service leading to one individual per unfilled service and excludes weekly standalone duties', async () => {
  const view = entry({ ministryType: 'service-leading', services: [service('2027-01-10'), service('2027-01-17')],
    slots: [assignment('2027-01-10')] })
  expect(view.text()).not.toContain('Standalone weekly duties')
  expect(view.text()).not.toContain('Welcome Team')
  expect(rows(view)).toHaveLength(1)
  await rows(view)[0]!.setValue('person:9')
  await action(view, 'Save as drafts').trigger('click')
  expect(view.emitted('save')?.[0]?.[0]).toMatchObject([{ label: 'Lead service', serviceSeriesId: 7,
    serviceOriginalDate: '2027-01-17', personId: 9, groupId: null }])
})

it('saves a different optional Scripture passage for each selected date', async () => {
  const view = entry({ ministryName: 'Bible Readers', ministryType: 'corporate-bible-reading',
    services: [service('2027-01-10'), service('2027-01-17'), service('2027-01-24')] })
  await rows(view)[0]!.setValue('person:9')
  await rows(view)[1]!.setValue('person:10')
  await rows(view)[2]!.setValue('person:9')
  const notes = view.findAll('input[aria-label^="Assignment note for "]')
  expect(notes).toHaveLength(3)
  await notes[0]!.setValue('  Romans 8:1–11  ')
  await notes[1]!.setValue('Psalm 23')
  await action(view, 'Save as drafts').trigger('click')
  const result = view.emitted('save')?.[0]?.[0] as Array<{note?: string}>
  expect(result.map(row => row.note)).toEqual(['Romans 8:1–11', 'Psalm 23', undefined])
  view.unmount()
})
