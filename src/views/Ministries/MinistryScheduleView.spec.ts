import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { type Duty, type Roster } from '@/api/rosters'
import MinistryScheduleView from './MinistryScheduleView.vue'

const { load, edit, review, publish, participate, plan, confirmServiceLeader } = vi.hoisted(() => ({
  load: vi.fn(), edit: vi.fn(), review: vi.fn(), publish: vi.fn(), participate: vi.fn(), plan: vi.fn(), confirmServiceLeader: vi.fn(),
}))
vi.mock('@/api/rosters', () => ({ rostersApi: { load, edit, review, publish, participate } }))
vi.mock('@/api/events', () => ({ eventsApi: { plan, confirmServiceLeader } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '4' } }) }))

const slot: Duty = {
  id: 19, departmentId: 4, revision: 2, state: 'published', assigneeName: 'Team B',
  label: 'Lead singing', serviceSeriesId: 8, serviceOriginalDate: '2026-12-20',
  dutyDate: null, startTime: null, personId: null, groupId: 2, planItemKind: null,
}
const roster: Roster = {
  ministryName: 'Worship', ministryType: 'worship', canEdit: true, people: [],
  teams: [{ id: 2, name: 'Team B' }, { id: 3, name: 'Team C' }],
  services: [{ seriesId: 8, date: '2026-12-20', originalDate: '2026-12-20', time: null, title: 'Sunday service', status: 'scheduled' }],
  slots: [slot, { ...slot, id: 20, assigneeName: 'Team C', groupId: 3, label: 'Sound check' }],
}
const editButton = 'button[aria-label^="Edit Lead singing for Team B"]'

it('gives each assignment a visible Edit button which opens and saves that specific duty', async () => {
  load.mockResolvedValue(structuredClone(roster))
  edit.mockResolvedValue({ ...slot, state: 'draft', assigneeName: 'Team C', groupId: 3 })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.get(editButton).text()).toBe('Edit')
  expect(view.find('button[aria-label^="Edit Sound check for Team C"]').exists()).toBe(true)
  await view.get(editButton).trigger('click')
  const form = view.get('form')
  expect(form.text()).toContain('Edit assignment')
  expect(form.text()).toContain('Publish it again')
  expect(form.get('select').element.value).toBe('team:2')
  await form.get('select').setValue('team:3')
  await form.trigger('submit')
  await flushPromises()
  expect(edit).toHaveBeenCalledWith('4', expect.objectContaining({ id: 19, revision: 2 }), expect.objectContaining({ groupId: 3, label: 'Lead singing' }))
  expect(view.text()).toContain('Team C · Lead singing · Draft')
  view.unmount()
})

it('does not present Edit for a read-only roster, but still shows who is assigned', async () => {
  load.mockResolvedValue({ ...roster, canEdit: false })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('Team B · Lead singing · Published')
  expect(view.find(editButton).exists()).toBe(false)
  expect(view.find('form').exists()).toBe(false)
  view.unmount()
})

it('distinguishes team members who declined from those still to reply', async () => {
  load.mockResolvedValue({ ...roster, slots: [{ ...slot, teamReplies: [
    { name: 'Alex', response: 'declined' }, { name: 'Blair', response: null },
  ] }] })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.get('summary').text()).toContain('1/2 replied')
  expect(view.get('summary').text()).toContain('1 declined')
  expect(view.get('details').text()).toContain('Awaiting reply')
})

it('leaves a non-rosterable group visible in published assignments but excludes it from new choices', async () => {
  load.mockResolvedValue({ ...roster, teams: [
    { id: 2, name: 'Team B', rosterable: false },
    { id: 3, name: 'Team C', rosterable: true },
  ] })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('Team B · Lead singing · Published')
  await view.get(editButton).trigger('click')
  expect(view.get('select option[value="team:2"]').attributes('disabled')).toBeDefined()
  expect(view.get('select option[value="team:3"]').attributes('disabled')).toBeUndefined()
  view.unmount()
})

it('separates roster setup from the dated schedule', async () => {
  load.mockResolvedValue({ ...roster, settings: { revision: 0, templates: [], positions: [], duties: [] } })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('Sunday service')
  expect(view.text()).not.toContain('Choose who normally serves')
  await view.findAll('nav button').find(b => b.text() === 'Teams & duties')!.trigger('click')
  expect(view.text()).toContain('Choose who normally serves')
  expect(view.text()).not.toContain('Sunday service')
  expect(view.find('[aria-label="Start of roster window"]').exists()).toBe(false)
  await view.findAll('nav button').find(b => b.text() === 'Schedule')!.trigger('click')
  expect(view.text()).toContain('Sunday service')
  view.unmount()
})

it('explains disabled teams and protects unsaved changes when switching tabs',async()=>{
  const settings={revision:1,duties:[],templates:[],positions:[]}
  load.mockResolvedValue({...roster,settings,slots:[],teams:[{id:3,name:'All Worship',rosterable:false}]})
  const view=mount(MinistryScheduleView,{global:{stubs:{RouterLink:RouterLinkStub}}})
  await flushPromises()
  expect(view.text()).toContain('No groups are enabled')
  await view.findAll('button').find(b=>b.text()==='View groups')!.trigger('click')
  expect(view.text()).toContain('All Worship')
  view.unmount()
  load.mockResolvedValue({...roster,settings,slots:[]})
  const editor=mount(MinistryScheduleView,{global:{stubs:{RouterLink:RouterLinkStub}}})
  await flushPromises()
  const click=(t:string)=>editor.findAll('button').find(b=>b.text()===t)!.trigger('click')
  await click('Teams & duties')
  await click('+ Piano')
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
  await click('Schedule')
  expect(confirm).toHaveBeenCalled()
  expect(editor.find('[aria-label="Piano"]').exists()).toBe(true)
  confirm.mockRestore()
  editor.unmount()
})

it('warns about overlap without blocking publication and restores a skipped date here', async () => {
  const draft = { ...slot, state: 'draft' }
  const omitted = { ...roster.services[0], seriesId: 12, title: 'Evening service', notRequired: true }
  load.mockResolvedValue({ ...roster, slots: [draft], services: [...roster.services, omitted], people: [{ id: 42, name: 'Joy' }] })
  review.mockResolvedValue([{ id: 19, busy: [42], absent: [], empty: false }])
  publish.mockResolvedValue([slot])
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  const click = async (text: string) => {
    await view.findAll('button').find(b => b.text() === text)!.trigger('click')
    await flushPromises()
  }
  await click('Publish 1 assignment')
  expect(view.text()).toContain('Joy has an overlapping duty')
  expect(publish).not.toHaveBeenCalled()
  await click('Publish anyway')
  expect(publish).toHaveBeenCalledWith('4', [draft])
  expect(view.text()).toContain('One assignment published.')
  await click('Restore date')
  expect(participate).toHaveBeenCalledWith('4', expect.objectContaining({ seriesId: 12 }))
  expect(view.text()).toContain('is back on the schedule')
  view.unmount()
})

it('keeps optional assignments visible without failed delivery warnings or outstanding replies', async () => {
  const optional = { responseExpected: false, delivery: 'blocked', response: null }
  load.mockResolvedValue({ ...roster, slots: [
    { ...slot, ...optional, groupId: null, personId: 3, assigneeName: 'Alex' },
    { ...slot, id: 20, teamReplies: [
      { ...optional, name: 'Alex', personId: 3 },
      { name: 'Blair', personId: 4, responseExpected: true, response: null },
      { ...optional, name: 'Casey', personId: 5, response: 'accepted' },
    ] },
  ] })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.get('summary').text()).toContain('1/2 replied')
  expect(view.get('summary').text()).toContain('1 optional')
  expect(view.text().match(/Reply optional/g)).toHaveLength(2)
  expect(view.text().match(/Awaiting reply/g)).toHaveLength(1)
  expect(view.text()).toContain('Accepted')
  expect(view.text()).not.toMatch(/Not delivered|Retry invitation|Send reminder/)
})

it('reviews and publishes only selected drafts, including after an availability retry', async () => {
  const rows = roster.slots.map(row => ({ ...row, state: 'draft' }))
  load.mockResolvedValue({ ...roster, slots: rows })
  review.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce([])
  publish.mockResolvedValueOnce([slot])
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('0 of 2 selected')
  await view.get('fieldset input[type=checkbox]').setValue(true)
  await view.findAll('button').find(b => b.text() === 'Publish 1 assignment')!.trigger('click')
  await flushPromises()
  expect(review).toHaveBeenLastCalledWith('4', [rows[0]])
  await view.findAll('button').find(b => b.text() === 'Check again and publish')!.trigger('click')
  await flushPromises()
  expect(publish).toHaveBeenLastCalledWith('4', [rows[0]])
  view.unmount()
})

it('lets a finaliser confirm a leader change on the Service Leading roster', async () => {
  load.mockResolvedValue({
    ministryName: 'Service Leading', ministryType: 'service-leading', canEdit: true, people: [{ id: 8, name: 'Blair' }],
    teams: [], services: [{ seriesId: 8, date: '2026-12-20', originalDate: '2026-12-20', time: null, title: 'Sunday service', status: 'scheduled' }],
    slots: [{ ...slot, personId: 8, groupId: null, assigneeName: 'Blair', label: 'Lead service' }],
  })
  plan.mockResolvedValue({
    leaderReview: true, finalLeaderName: 'Alex', canFinalise: true, leaderReply: null,
    serviceLeader: { id: 8, name: 'Blair' }, leaderSlotId: 19,
  })
  confirmServiceLeader.mockResolvedValue({ confirmed: true })
  plan.mockResolvedValueOnce({
    leaderReview: true, finalLeaderName: 'Alex', canFinalise: true, leaderReply: null,
    serviceLeader: { id: 8, name: 'Blair' }, leaderSlotId: 19,
  }).mockResolvedValueOnce({ leaderReview: false, serviceLeader: { id: 8, name: 'Blair' } })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('The final plan still shows Alex. Review the change.')
  await view.findAll('button').find(b => b.text() === 'Confirm change')!.trigger('click')
  await flushPromises()
  expect(confirmServiceLeader).toHaveBeenCalledWith(8, '2026-12-20', 8, 19)
  expect(view.text()).toContain('Leader change confirmed.')
  expect(view.text()).not.toContain('Confirm change')
  view.unmount()
})

it('lets a Bible reading coordinator add or change a published assignment note without changing the reader', async () => {
  const reader = { ...slot, label: 'Corporate Scripture reading', personId: 9, groupId: null,
    assigneeName: 'Casey Smith', planItemKind: 'reading' as const, note: 'Psalm 23', response: 'accepted' as const }
  load.mockResolvedValue({ ...roster, ministryName: 'Bible Readers', ministryType: 'corporate-bible-reading',
    teams: [], people: [{ id: 9, name: 'Casey Smith' }], slots: [reader] })
  edit.mockResolvedValue({ ...reader, note: 'Romans 8:1–11', revision: 3 })
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  expect(view.text()).toContain('Psalm 23')
  await view.get('button[aria-label^="Edit Corporate Scripture reading"]').trigger('click')
  const form = view.get('form')
  expect(form.text()).toContain('Scripture reading / notes (optional)')
  await form.get('textarea').setValue('Romans 8:1–11')
  expect(form.get('button[type="submit"]').text()).toBe('Save note')
  await form.trigger('submit')
  await flushPromises()
  expect(edit).toHaveBeenCalledWith('4', expect.objectContaining({ id: 19, revision: 2 }),
    expect.objectContaining({ note: 'Romans 8:1–11', personId: 9 }))
  expect(view.text()).toContain('Romans 8:1–11')
  expect(view.text()).toContain('Assignment note saved.')
  expect(view.text()).toContain('Published')
  view.unmount()
})

it('filters service dates by duty or unassigned status without changing the roster', async () => {
  const data = structuredClone(roster)
  data.services.push({ ...data.services[0]!, seriesId: 9, title: 'Evening service' })
  load.mockResolvedValue(data)
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  const query = view.get('[aria-label="Search service assignments"]')
  await query.setValue('sound check')
  expect(view.text()).toContain('Sunday service')
  expect(view.text()).not.toContain('Evening service')
  await query.setValue('')
  await view.get('[aria-label="Filter service assignments"]').setValue('empty')
  expect(view.text()).toContain('Evening service')
  expect(view.text()).not.toContain('Sunday service')
  view.unmount()
})

it('filters team slots independently of individual assignments', async () => {
  const data = structuredClone(roster)
  data.slots = []
  data.settings = { revision: 1, positions: [], duties: [], templates: [
    { team: 2, seats: [{ position: 'Guitar', personId: null }] },
  ] }
  data.lineups = []
  load.mockResolvedValue(data)
  const view = mount(MinistryScheduleView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  const filter = view.get('[aria-label="Filter scheduled teams"]')
  await filter.setValue('draft')
  expect(view.text()).toContain('No matching team slots')
  await filter.setValue('empty')
  expect(view.text()).toContain('Sunday service')
  view.unmount()
})
