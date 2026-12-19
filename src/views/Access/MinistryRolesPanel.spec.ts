import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import MinistryRolesPanel from './MinistryRolesPanel.vue'

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get, put } }))
vi.mock('@/accessSession', () => ({ refreshAccessIdentity: vi.fn(async () => {}) }))
it('reviews ministry-specific roles, keeps membership separate and saves the expected revision', async () => {
  const row = { key: 'service-leading', label: 'Service Leading', ministry: 'Sunday leads', active: true,
    revision: 0, leader: [], member: [], suggestedLeader: [2], suggestedMember: [3],
    people: [{id: 5, name: 'Casey', position: 'member'}] }
  get.mockImplementation(async (url: string) => ({ data: url === '/access/roles' ? [
    { id: 1, name: 'Superadmin', key: 'superadmin', grants: [] },
    { id: 2, name: 'Ministry Coordinator', key: 'ministry-coordinator', grants: [{permission: 'ministry.groups', scope: 'ministry'}] },
    { id: 3, name: 'Service Leader', key: 'service-leader', grants: [{permission: 'services.edit', scope: 'global'}] },
  ] : [row] }))
  put.mockResolvedValue({data: {...row, revision: 1, leader: [2], member: [3]}})
  const view = mount(MinistryRolesPanel)
  await flushPromises()
  expect(view.findAll('input')).toHaveLength(4)
  await view.get('button').trigger('click')
  expect(view.text()).toContain('edit and finalise all services')
  expect(view.text()).toContain('Granting ministry only')
  expect(view.text()).toContain('Casey')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  await view.get('form').trigger('submit')
  expect(put).not.toHaveBeenCalled()
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/access/ministry-roles/service-leading', {revision: 0, leader: [2], member: [3], groupLeaders: false})
  expect(view.get('[role=status]').text()).toContain('saved')
  confirm.mockRestore()
})
