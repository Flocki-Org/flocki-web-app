import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import NotificationRulesView from './NotificationRulesView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/axios', () => ({ axios: api }))

const path = '/notification-rules'
const rule = { id: 42, eventType: 'sermon.created', scopeId: null, targetKind: 'person', targetId: '11', enabled: false }
const makePage = () => ({
  canManage: true, admin: true,
  types: [{ key: 'sermon.created', label: 'Sermon created', scopeKind: 'optional' }, { key: 'people_flow.task_completed', label: 'Task completed', scopeKind: 'group' }, { key: 'person.created', label: 'Person added', scopeKind: 'global' }],
  groups: [{ id: 5, label: 'Worship Team' }, { id: 6, label: 'Hospitality' }],
  roles: [{ id: 7, label: 'Team Lead', scopeIds: [5] }, { id: 8, label: 'Coordinator', scopeIds: [6] }],
  people: [{ id: 11, label: 'Alex Meyer', scopeIds: [5] }, { id: 12, label: 'Beth Nova', scopeIds: [] }],
  channels: [{ id: 'C7', label: '#worship-team', scopeIds: [5] }],
  directMessages: [{ id: '11', label: 'Alex Meyer', scopeIds: [5] }, { id: '17', label: 'Casey M', scopeIds: [] }],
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
  const selects = view.findAll('select')
  await selects[0]!.setValue('sermon.created')
  await view.get('[name="recipient"]').setValue('11')
  api.get.mockResolvedValueOnce({ data: { ...makePage(), rules: [{ ...rule, enabled: true }] } })
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'sermon.created', scopeId: null, targetKind: 'person', targetId: '11', enabled: true,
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
  const selects = view.findAll('select')
  expect((view.get('[name="recipient"]').element as HTMLSelectElement).value).toBe('11')
  await selects[2]!.setValue('channel')
  expect((view.get('[name="recipient"]').element as HTMLSelectElement).value).toBe('')
  await view.get('[name="recipient"]').setValue('C7')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.put).toHaveBeenCalledWith(path + '/42', {
    eventType: 'sermon.created', scopeId: null, targetKind: 'channel', targetId: 'C7', enabled: false,
  })
  view.unmount()
})

it('does not expose whole-church scope to a group manager and preserves edits on server rejection', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), admin: false, channels: [] } })
  api.post.mockRejectedValue({ response: { status: 403, data: { detail: 'This recipient is not available for that group.' } } })
  const view = await render()
  expect(view.text()).toContain('for the groups you oversee')
  await button(view, 'Add rule').trigger('click')
  expect(view.text()).not.toContain('Whole church')
  const selects = view.findAll('select')
  await selects[0]!.setValue('sermon.created')
  await selects[2]!.setValue('channel')
  expect(view.text()).toContain('No approved Slack channels are available')
  await selects[2]!.setValue('inbox')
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

it('forces the event type’s scope and leaves only that group’s eligible destinations', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  const selects = view.findAll('select')
  await selects[0]!.setValue('people_flow.task_completed')
  expect((selects[1]!.element as HTMLSelectElement).value).toBe('5')
  expect(selects[1]!.text()).not.toContain('Whole church')
  expect(view.get('[name="recipient"]').text()).toContain('Alex Meyer')
  expect(view.get('[name="recipient"]').text()).not.toContain('Beth Nova')
  await selects[0]!.setValue('person.created')
  expect(selects[1]!.attributes('disabled')).toBeDefined()
  expect(selects[1]!.text()).toContain('Whole church')
  expect(view.get('[name="recipient"]').text()).toContain('Beth Nova')
  view.unmount()
})

it('offers only linked Slack DM destinations eligible for the selected group', async () => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  const [event, , kind] = view.findAll('select')
  const recipient = view.get('[name="recipient"]')
  await event!.setValue('people_flow.task_completed')
  await recipient.setValue('11')
  await kind!.setValue('slack_dm')
  expect((recipient.element as HTMLSelectElement).value).toBe('')
  expect(recipient.text()).toContain('Alex Meyer')
  expect(recipient.text()).not.toContain('Beth Nova')
  expect(recipient.text()).not.toContain('Casey M')
  await recipient.setValue('11')
  const row = { ...rule, eventType: 'people_flow.task_completed', scopeId: 5, targetKind: 'slack_dm', enabled: true }
  api.get.mockResolvedValueOnce({ data: { ...makePage(), rules: [row] } })
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'people_flow.task_completed', scopeId: 5, targetKind: 'slack_dm', targetId: '11', enabled: true,
  })
  expect(view.get('[aria-label="Configured notification rules"]').text()).toContain('Slack DM: Alex Meyer')
  await button(view, 'Edit').trigger('click')
  expect((view.findAll('select')[2]!.element as HTMLSelectElement).value).toBe('slack_dm')
  view.unmount()
})

it('explains unavailable Slack DMs and prevents saving without an eligible recipient', async () => {
  api.get.mockResolvedValue({ data: { ...makePage(), directMessages: [] } })
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  const [event, , kind] = view.findAll('select')
  await event!.setValue('sermon.created')
  await kind!.setValue('slack_dm')
  expect(view.text()).toContain('Recipients must link their Slack account and enable Slack DMs.')
  expect(button(view, 'Save rule').attributes('disabled')).toBeDefined()
  await view.get('form').trigger('submit')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it.each([
  ['inbox', 'group', 'group', '5', 'Worship Team', 'Hospitality'],
  ['inbox', 'role', 'role', '7', 'Team Lead', 'Coordinator'],
  ['slack_dm', 'group', 'slack_dm_group', '5', 'Worship Team', 'Hospitality'],
  ['slack_dm', 'role', 'slack_dm_role', '7', 'Team Lead', 'Coordinator'],
])('allows %s to a %s while filtering to the chosen group scope', async (delivery, recipientKind, targetKind, targetId, label, excluded) => {
  const view = await render()
  await button(view, 'Add rule').trigger('click')
  expect(view.get('#notification-rule-scope-help').text()).toContain('It does not choose who receives it')
  expect(view.get('#notification-rule-scope-help').text()).toContain('Whole church includes all groups')
  await view.findAll('select')[0]!.setValue('people_flow.task_completed')
  expect(view.get('#notification-rule-scope-help').text()).toContain('Only activity tagged to this group')
  await view.get('[name="delivery"]').setValue(delivery)
  await view.get('[name="recipient-kind"]').setValue(recipientKind)
  const recipient = view.get('[name="recipient"]')
  expect(recipient.text()).toContain(label)
  expect(recipient.text()).not.toContain(excluded)
  if (delivery === 'slack_dm') expect(view.text()).toContain('who linked Slack and enabled Slack DMs')
  await recipient.setValue(targetId)
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(path, {
    eventType: 'people_flow.task_completed', scopeId: 5, targetKind, targetId, enabled: true,
  })
  view.unmount()
})
