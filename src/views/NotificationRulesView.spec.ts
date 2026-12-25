import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import NotificationRulesView from './NotificationRulesView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/axios', () => ({ axios: api }))

const path = '/notification-rules'
const rule = { id: 42, eventType: 'sermon.created', scopeId: null, scopeRoleId: null, targetKind: 'person', targetId: '11', enabled: false }
const makePage = () => ({
  canManage: true, admin: true,
  types: [
    { key: 'sermon.created', label: 'Sermon created', scopeKind: 'optional', filterKinds: ['group'] },
    { key: 'people_flow.task_completed', label: 'Task completed', scopeKind: 'party', filterKinds: ['group', 'role'] },
    { key: 'person.created', label: 'Person added', scopeKind: 'global', filterKinds: [] },
    { key: 'services.plan_finalized', label: 'Service plan finalised', scopeKind: 'global', filterKinds: [] },
  ],
  groups: [{ id: 5, label: 'Worship Team' }, { id: 6, label: 'Hospitality' }],
  roles: [{ id: 7, label: 'Team Lead', scopeIds: [5] }, { id: 8, label: 'Coordinator', scopeIds: [6] }],
  people: [{ id: 11, label: 'Alex Meyer', scopeIds: [5] }, { id: 12, label: 'Beth Nova', scopeIds: [] }],
  channels: [{ id: 'C7', label: '#worship-team', scopeIds: [5] }],
  directMessages: [{ id: '11', label: 'Alex Meyer', scopeIds: [5] }, { id: '17', label: 'Casey M', scopeIds: [] }],
  telegramPeople: [{ id: '101', label: 'Alex Meyer (linked)', scopeIds: [5] }, { id: '88', label: 'No account', scopeIds: [6] }],
  telegramGroups: [{ id: '5', label: 'Worship Team', scopeIds: [5] }],
  rules: [],
})

beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockResolvedValue({ data: makePage() })
  api.post.mockResolvedValue({})
  api.put.mockResolvedValue({})
  api.delete.mockResolvedValue({})
})

async function render() {
  const view = mount(NotificationRulesView)
  await flushPromises()
  return view
}

type View = Awaited<ReturnType<typeof render>>
function button(view: View, label: string) {
  return view.findAll('button').find(b => b.text() === label)!
}

it('adds a rule for a person and refreshes the list after saving', async () => {
  const view = await render()
  expect(view.text()).toContain('No notification rules yet')
  await button(view, 'Add rule').trigger('click')
  expect(button(view, 'Save rule').attributes('disabled')).toBeDefined()
  await view.get('[name="activity-type"]').setValue('sermon.created')
  await view.get('[name="recipient"]').setValue('11')
  api.get.mockResolvedValueOnce({ data: { ...makePage(), rules: [{ ...rule, enabled: true }] } })
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'sermon.created', scopeId: null, scopeRoleId: null, targetKind: 'person', targetId: '11', enabled: true,
  })
  expect(view.get('[role="status"]').text()).toBe('Notification rule added.')
  expect(view.get('[aria-label="Configured notification rules"]').text()).toContain('Flocki inbox: Alex Meyer')
  view.unmount()
})

it('edits an existing rule and clears the previous target when switching to Slack', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), rules: [rule] } })
  const view = await render()
  expect(view.text()).toContain('Paused')
  await button(view, 'Edit').trigger('click')
  expect((view.get('[name="recipient"]').element as HTMLSelectElement).value).toBe('11')
  await view.get('[name="delivery"]').setValue('channel')
  expect((view.get('[name="recipient"]').element as HTMLSelectElement).value).toBe('')
  await view.get('[name="recipient"]').setValue('C7')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.put).toHaveBeenCalledWith(path + '/42', {
    eventType: 'sermon.created', scopeId: null, scopeRoleId: null, targetKind: 'channel', targetId: 'C7', enabled: false,
  })
  view.unmount()
})

it('does not expose whole-church scope to a group manager and preserves edits on server rejection', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), admin: false, channels: [] } })
  api.post.mockRejectedValue({ response: { status: 403, data: { detail: 'This recipient is not available for that group.' } } })
  const view = await render()
  expect(view.text()).toContain('for the groups you oversee')
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('people_flow.task_completed')
  expect(view.get('[name="event-scope"]').text()).not.toContain('Any')
  expect(view.get('[name="event-scope"]').text()).not.toContain('Team Lead')
  expect(button(view, 'Save rule').attributes('disabled')).toBeDefined()
  await view.get('[name="event-scope"]').setValue('group:5')
  await view.get('[name="delivery"]').setValue('channel')
  expect(view.text()).toContain('No approved Slack channels are available')
  await view.get('[name="delivery"]').setValue('inbox')
  await view.get('[name="recipient"]').setValue('11')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, expect.objectContaining({ scopeId: 5 }))
  expect(view.get('[role="alert"]').text()).toContain('not available for that group')
  expect((view.get('[name="recipient"]').element as HTMLSelectElement).value).toBe('11')
  view.unmount()
})

it('requires explicit confirmation before removal and refreshes after removal', async () => {
  api.get.mockResolvedValueOnce({ data: { ...makePage(), rules: [rule] } })
  const view = await render()
  await button(view, 'Remove').trigger('click')
  expect(api.delete).not.toHaveBeenCalled()
  await button(view, 'Cancel').trigger('click')
  expect(api.delete).not.toHaveBeenCalled()
  await button(view, 'Remove').trigger('click')
  await button(view, 'Remove rule').trigger('click')
  await flushPromises()
  expect(api.delete).toHaveBeenCalledWith(path + '/42')
  expect(view.get('[role="status"]').text()).toBe('Notification rule removed.')
  expect(view.text()).toContain('No notification rules yet')
  view.unmount()
})

it('explains load failures and does not render the editor for an unauthorized viewer', async () => {
  api.get.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce({ response: { status: 403 } })
  const view = await render()
  expect(view.get('[role="alert"]').text()).toContain('Could not load notification rules')
  await button(view, 'Try again').trigger('click')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('do not have permission')
  expect(view.text()).not.toContain('Add rule')
  expect(view.find('form').exists()).toBe(false)
  view.unmount()
})

it('defaults offered filters to Any, hides unsupported filters, and clears the previous selection', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  expect(view.find('[name="event-scope"]').exists()).toBe(false)
  await view.get('[name="activity-type"]').setValue('people_flow.task_completed')
  expect((view.get('[name="event-scope"]').element as HTMLSelectElement).value).toBe('any')
  expect(view.get('[name="event-scope"]').text()).not.toContain('Team Lead')
  await view.get('[name="event-scope"]').setValue('group:5')
  expect(view.get('[name="recipient"]').text()).toContain('Alex Meyer')
  expect(view.get('[name="recipient"]').text()).not.toContain('Beth Nova')
  await view.get('[name="activity-type"]').setValue('services.plan_finalized')
  expect(view.find('[name="event-scope"]').exists()).toBe(false)
  expect(view.get('[name="recipient"]').text()).toContain('Beth Nova')
  await view.get('[name="recipient"]').setValue('12')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, expect.objectContaining({scopeId:null,scopeRoleId:null}))
  view.unmount()
})

it('offers only linked Slack DM destinations eligible for the selected group', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  const recipient = view.get('[name="recipient"]')
  await view.get('[name="activity-type"]').setValue('people_flow.task_completed')
  await view.get('[name="event-scope"]').setValue('group:5')
  await recipient.setValue('11')
  await view.get('[name="delivery"]').setValue('slack_dm')
  expect((recipient.element as HTMLSelectElement).value).toBe('')
  expect(recipient.text()).toContain('Alex Meyer')
  expect(recipient.text()).not.toContain('Beth Nova')
  expect(recipient.text()).not.toContain('Casey M')
  await recipient.setValue('11')
  const row = { ...rule, eventType: 'people_flow.task_completed', scopeId: 5, scopeRoleId: null, targetKind: 'slack_dm', enabled: true }
  api.get.mockResolvedValueOnce({ data: { ...makePage(), rules: [row] } })
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'people_flow.task_completed', scopeId: 5, scopeRoleId: null, targetKind: 'slack_dm', targetId: '11', enabled: true,
  })
  expect(view.get('[aria-label="Configured notification rules"]').text()).toContain('Slack DM: Alex Meyer')
  await button(view, 'Edit').trigger('click')
  expect((view.get('[name="delivery"]').element as HTMLSelectElement).value).toBe('slack_dm')
  view.unmount()
})

it('explains unavailable Slack DMs and prevents saving without an eligible recipient', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), directMessages: [] } })
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('sermon.created')
  await view.get('[name="delivery"]').setValue('slack_dm')
  expect(view.text()).toContain('Recipients must link their Slack account and enable Slack DMs.')
  expect(button(view, 'Save rule').attributes('disabled')).toBeDefined()
  await view.get('form').trigger('submit')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it.each([
  ['inbox', 'group', 'group', '5', 'Worship Team', 'Hospitality'],
  ['slack_dm', 'group', 'slack_dm_group', '5', 'Worship Team', 'Hospitality'],
])('allows %s to a %s while filtering to the chosen group scope', async (delivery, recipientKind, targetKind, targetId, label, excluded) => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('people_flow.task_completed')
  expect(view.get('#notification-rule-scope-help').text()).toContain('It does not choose who receives it')
  expect(view.get('#notification-rule-scope-help').text()).toContain('Any includes all matching activity')
  await view.get('[name="event-scope"]').setValue('group:5')
  await view.get('[name="delivery"]').setValue(delivery)
  expect(view.find('[name="recipient-kind"] option[value="role"]').exists()).toBe(false)
  await view.get('[name="recipient-kind"]').setValue(recipientKind)
  const recipient = view.get('[name="recipient"]')
  expect(recipient.text()).toContain(label)
  expect(recipient.text()).not.toContain(excluded)
  if (delivery === 'slack_dm') expect(view.text()).toContain('who linked Slack and enabled Slack DMs')
  await recipient.setValue(targetId)
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'people_flow.task_completed', scopeId: 5, scopeRoleId: null, targetKind, targetId, enabled: true,
  })
  view.unmount()
})

it('shows only the predefined filter kinds for each activity and excludes security roles from filters', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('sermon.created')
  expect(view.find('optgroup[label="Groups"]').exists()).toBe(true)
  expect(view.find('optgroup[label="Roles"]').exists()).toBe(false)
  await view.get('[name="activity-type"]').setValue('people_flow.task_completed')
  expect(view.find('optgroup[label="Roles"]').exists()).toBe(false)
  await view.get('[name="recipient"]').setValue('12')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType:'people_flow.task_completed',scopeId:null,scopeRoleId:null,targetKind:'person',targetId:'12',enabled:true,
  })
  view.unmount()
})

it('requires explicit review and leaves an incompatible legacy rule disabled until enabled by the user', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), rules: [
    {...rule,eventType:'services.plan_finalized',scopeId:5,enabled:true,needsReview:true},
  ] } })
  const view = await render()
  expect(view.text()).toContain('Paused · Review activity filter')
  await button(view, 'Edit').trigger('click')
  expect(view.text()).toContain('The previous filter no longer applies')
  expect(view.find('[name="event-scope"]').exists()).toBe(false)
  expect((view.get('form input[type="checkbox"]').element as HTMLInputElement).checked).toBe(false)
  expect(api.put).not.toHaveBeenCalled()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.put).toHaveBeenCalledWith(path+'/42',expect.objectContaining({scopeId:null,scopeRoleId:null,enabled:false}))
  view.unmount()
})

it('blocks incompatible email templates and saves a compatible group rule', async () => {
  const page = makePage()
  api.get.mockResolvedValue({ data: { ...page, emailConfigured: true,
    types: page.types.map(t => ({ ...t, variables: t.key === 'person.created' ? ['person.name'] : [] })),
    emailTemplates: [{ id: 3, name: 'Welcome', variables: ['person.name'] }],
  } })
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('sermon.created')
  await view.get('[name="delivery"]').setValue('email')
  await view.get('[name="recipient-kind"]').setValue('group')
  await view.get('[name="recipient"]').setValue('5')
  await view.get('[name="email-template"]').setValue('3')
  expect(view.text()).toContain('Unavailable for this activity')
  expect(button(view, 'Save rule').attributes('disabled')).toBeDefined()
  await view.get('[name="activity-type"]').setValue('person.created')
  await view.get('form').trigger('submit')
  expect(api.post).toHaveBeenCalledWith(path, expect.objectContaining({ targetKind: 'email_group', templateId: 3 }))
})

it('reorders email content and restores a historical version without publishing it', async () => {
  const template = { id: 8, name: 'News', subject: 'Update', heading: 'Hello', body: 'First\nSecond',
    footer: '', accent: '#075985', button: 'Open', variables: [] }
  api.get.mockResolvedValueOnce({data: {...makePage(), emailTemplates:[template]}})
    .mockResolvedValueOnce({data:[{id:1, createdAt:'2026-12-18T10:00', snapshot:{...template, body:'Older'}}]})
  const view = await render()
  await button(view,'Email templates').trigger('click')
  await view.get('select').setValue('8')
  await flushPromises()
  await view.get('[aria-label="Move down"]').trigger('click')
  expect((view.get('textarea').element as HTMLTextAreaElement).value).toBe('Second')
  await button(view,'Restore draft').trigger('click')
  expect((view.get('textarea').element as HTMLTextAreaElement).value).toBe('Older')
  expect(api.put).not.toHaveBeenCalled()
})

it('shows only the selected step and writes to the central rule endpoint', async () => {
  const page = makePage()
  const eventType = 'people_flow.step_entered'
  const entry = { ...rule, eventType, stepId: 9, notifyActor: false }
  api.get.mockResolvedValue({ data: {
    ...page, types: [...page.types, { key: eventType, label: 'Step entered', scopeKind: 'global' }],
    flowSteps: [{ id: 9, label: 'Membership / Interview', state: 'published' }],
    rules: [entry, rule],
  } })
  const view = mount(NotificationRulesView, { props: { stepId: 9 } })
  await flushPromises()
  expect(view.text()).toContain('Membership / Interview')
  expect(view.text()).not.toContain('Sermon created')
  await view.findAll('button').find(b => b.text() === 'Edit')!.trigger('click')
  await view.get('[name="notify-actor"]').setValue(true)
  await view.get('form').trigger('submit')
  expect(api.put).toHaveBeenCalledWith(path + '/42', expect.objectContaining({ stepId: 9, notifyActor: true }))
  const central = await render()
  expect(central.text()).toContain('Membership / Interview')
  await button(central, 'Edit').trigger('click')
  expect((central.get('[name="flow-step"]').element as HTMLSelectElement).value).toBe('9')
})

it('shows only the selected ministry column and writes a column rule', async () => {
  const page = makePage()
  const eventType = 'ministry_task.column_entered'
  const entry = { ...rule, eventType, columnId: 4, notifyActor: false }
  api.get.mockResolvedValue({ data: {
    ...page, types: [...page.types, { key: eventType, label: 'Column entered', scopeKind: 'global', filterKinds: [] }],
    taskColumns: [{ id: 4, ministryId: 2, label: 'Buildings / Done' }],
    rules: [entry, rule],
  } })
  const view = mount(NotificationRulesView, { props: { columnId: 4 } })
  await flushPromises()
  expect(view.text()).toContain('Column notifications')
  expect(view.text()).toContain('Buildings / Done')
  expect(view.text()).not.toContain('Sermon created')
  await view.findAll('button').find(b => b.text() === 'Edit')!.trigger('click')
  await view.get('[name="notify-actor"]').setValue(true)
  await view.get('form').trigger('submit')
  expect(api.put).toHaveBeenCalledWith(path + '/42', expect.objectContaining({ columnId: 4, notifyActor: true }))
  view.unmount()
})

it.each([
  ['telegram_dm', 'person', '88', 'Telegram private message'],
  ['telegram_dm_group', 'group', '5', 'Telegram linked members'],
  ['telegram_chat', 'group', '5', 'Telegram mapped chat'],
  ['telegram_both', 'group', '5', 'Telegram chat and linked members'],
] as const)('saves a %s rule for the matching recipient', async (delivery, _kind, targetId, label) => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('sermon.created')
  await view.get('[name="delivery"]').setValue(delivery)
  expect(view.find('[name="recipient-kind"]').exists()).toBe(false)
  await view.get('[name="recipient"]').setValue(targetId)
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, expect.objectContaining({ targetKind: delivery, targetId }))
  view.unmount()
  api.get.mockResolvedValue({ data: { ...makePage(), rules: [{ ...rule, targetKind: delivery, targetId, enabled: true }] } })
  const shown = await render()
  expect(shown.get('[aria-label="Configured notification rules"]').text()).toContain(label)
  shown.unmount()
})

it('offers Telegram delivery in an embedded step editor', async () => {
  const eventType = 'people_flow.step_entered'
  api.get.mockResolvedValue({ data: {
    ...makePage(), types: [{ key: eventType, label: 'Step entered', scopeKind: 'global' }],
    flowSteps: [{ id: 9, label: 'Membership / Interview', state: 'published' }],
  } })
  const view = mount(NotificationRulesView, { props: { stepId: 9 } })
  await flushPromises()
  await view.findAll('button').find(b => b.text() === 'Add rule')!.trigger('click')
  expect(view.get('[name="delivery"]').text()).toContain('Telegram private message')
  await view.get('[name="delivery"]').setValue('telegram_chat')
  expect(view.text()).toContain('Shared Telegram chats can include people outside Flocki')
  view.unmount()
})

it('stages a rule for a new step without creating a church-wide rule', async () => {
  const eventType = 'people_flow.step_entered'
  api.get.mockResolvedValue({ data: {
    ...makePage(), types: [{ key: eventType, label: 'Step entered', scopeKind: 'global' }],
  } })
  const view = mount(NotificationRulesView, { props: { stepId: 0 } })
  await flushPromises()
  await view.findAll('button').find(b => b.text() === 'Add rule')!.trigger('click')
  expect(view.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  await view.get('[name="recipient-kind"]').setValue('group')
  await view.get('[name="recipient"]').setValue('5')
  await view.get('form').trigger('submit')
  expect(view.emitted('update:staged')?.[0][0]).toEqual([
    expect.objectContaining({ eventType, targetKind: 'group', targetId: '5', notifyActor: false }),
  ])
  expect(api.post).not.toHaveBeenCalled()
})

it('uses Person IDs, not account IDs, and only mapped groups for Telegram chats', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  await view.get('[name="activity-type"]').setValue('sermon.created')
  await view.get('[name="delivery"]').setValue('telegram_dm')
  expect(view.get('[name="recipient"]').text()).toContain('No account')
  expect(view.get('[name="recipient"]').find('option[value="11"]').exists()).toBe(false)
  expect(view.get('[name="recipient"]').find('option[value="101"]').exists()).toBe(true)
  await view.get('[name="delivery"]').setValue('telegram_chat')
  expect(view.get('[name="recipient"]').find('option[value="6"]').exists()).toBe(false)
  await view.get('[name="delivery"]').setValue('telegram_dm_group')
  expect(view.get('[name="recipient"]').find('option[value="6"]').exists()).toBe(true)
  view.unmount()
})
