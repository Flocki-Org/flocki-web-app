import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import RemoveServiceItemDialog from './RemoveServiceItemDialog.vue'

it('names the item, focuses Cancel, and never confirms from Cancel or a native close', async () => {
  const view = mount(RemoveServiceItemDialog, { props: { itemName: 'Offering', concurrentSongs: 1 } })
  const dialog = view.get('dialog')
  const close = vi.fn()
  dialog.element.close = close
  expect(view.get('#remove-service-item-detail').text()).toContain('Offering')
  expect(view.get('#remove-service-item-detail').text()).toContain('will stay in the plan')
  expect(view.get('button[autofocus]').text()).toBe('Cancel')
  await view.get('button[autofocus]').trigger('click')
  expect(close).toHaveBeenCalledOnce()
  await dialog.trigger('close')
  expect(view.emitted('confirm')).toBeUndefined()
  expect(view.emitted('close')).toHaveLength(1)
})

it('only confirms through the explicit danger action and disables it during a pending save', async () => {
  const view = mount(RemoveServiceItemDialog, { props: { itemName: 'Corporate Prayer', concurrentSongs: 0, busy: true } })
  const button = view.get<HTMLButtonElement>('.app-danger-btn')
  expect(button.element.disabled).toBe(true)
  expect(view.text()).not.toContain('songs scheduled')
  await button.trigger('click')
  expect(view.emitted('confirm')).toBeUndefined()
  await view.setProps({ busy: false })
  await button.trigger('click')
  expect(view.emitted('confirm')).toHaveLength(1)
})
