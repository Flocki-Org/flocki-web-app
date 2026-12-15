import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DatePickerField from './DatePickerField.vue'
import { calendarDays, calendarIso, changeCalendarMonth, parseCalendarDate } from './datePickerCalendar'

describe('calendar date arithmetic', () => {
  it('rejects impossible manual dates, uses Monday weeks, and clips month jumps to leap day', () => {
    expect(parseCalendarDate('2026-02-29')).toBeNull()
    expect(parseCalendarDate('0099-01-01')?.getFullYear()).toBe(99)
    const cells = calendarDays(parseCalendarDate('2028-02-12')!)
    expect(cells).toHaveLength(42)
    expect(calendarIso(cells[0])).toBe('2028-01-31')
    expect(calendarIso(changeCalendarMonth(parseCalendarDate('2028-01-31')!, 2028, 1))).toBe('2028-02-29')
  })
})

describe('Flocki date picker', () => {
  async function show(options: Parameters<typeof mount<typeof DatePickerField>>[1] = {}) {
    const view = mount(DatePickerField, { attachTo: document.body, ...options })
    await view.get('[aria-label="Open calendar"]').trigger('click')
    await flushPromises()
    return view
  }

  it('opens on the current value, honors min/max in every month, selects an ISO date, and restores focus', async () => {
    const view = await show({ props: { modelValue: '2026-12-18', min: '2026-12-17', max: '2026-12-21' }, attrs: { id: 'service-date', required: true } })
    try {
      expect(view.get('[role="grid"]').attributes('aria-label')).toBe('December 2026')
      const selected = view.get('[data-current-day]')
      expect(selected.text()).toBe('18')
      expect(selected.element.closest('td')?.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(selected.element)
      expect(view.get('[aria-label="Previous month"]').attributes('disabled')).toBeDefined()
      expect(view.get('[aria-label="Next month"]').attributes('disabled')).toBeDefined()
      const blocked = view.findAll('tbody button').find(button => button.text() === '16')!
      expect(blocked.attributes('disabled')).toBeDefined()
      const chosen = view.findAll('tbody button').find(button => button.text() === '21')!
      await chosen.trigger('click')
      await flushPromises()
      expect(view.emitted('update:modelValue')).toEqual([['2026-12-21']])
      expect(view.find('[role="dialog"]').exists()).toBe(false)
      expect(document.activeElement).toBe(view.get('[aria-label="Open calendar"]').element)
      expect(view.get('input').attributes()).toMatchObject({ id: 'service-date', type: 'date', min: '2026-12-17', max: '2026-12-21' })
      expect(view.get('input').attributes('required')).toBeDefined()
    } finally { view.unmount() }
  })

  it('moves via arrows, week boundaries and month keys without picking, then Escape dismisses', async () => {
    const view = await show({ props: { modelValue: '2028-01-31' } })
    try {
      const current = () => view.get('[data-current-day]')
      await current().trigger('keydown', { key: 'PageDown' })
      await flushPromises()
      expect(view.get('[role="grid"]').attributes('aria-label')).toBe('February 2028')
      expect(current().text()).toBe('29')
      await current().trigger('keydown', { key: 'ArrowRight' })
      await flushPromises()
      expect(view.get('[role="grid"]').attributes('aria-label')).toBe('March 2028')
      expect(current().text()).toBe('1')
      await current().trigger('keydown', { key: 'Home' })
      await flushPromises()
      expect(current().text()).toBe('28')
      await current().trigger('keydown', { key: 'Escape' })
      expect(view.find('[role="dialog"]').exists()).toBe(false)
      expect(view.emitted('update:modelValue')).toBeUndefined()
    } finally { view.unmount() }
  })

  it('supports month/year jumps for historical dates and manual editing while disabled fields cannot open', async () => {
    const view = await show({ props: { modelValue: '2026-01-31' } })
    try {
      const heading = view.get('button[aria-expanded="false"]:not([aria-haspopup])')
      expect(heading.text()).toBe('January 2026')
      await heading.trigger('click')
      await flushPromises()
      const year = view.get('input[inputmode=numeric]')
      expect(document.activeElement).toBe(year.element)
      await year.setValue('1978')
      await view.get('button[aria-label="February"]').trigger('click')
      await flushPromises()
      expect(view.emitted('update:modelValue')).toBeUndefined()
      expect(view.get('[role="grid"]').attributes('aria-label')).toBe('February 1978')
      expect(view.get('[data-current-day]').text()).toBe('28')
      await view.get('[aria-label="Close calendar"]').trigger('click')
      await view.get('input').setValue('1980-02-29')
      const changes = view.emitted('update:modelValue')
      expect(changes?.at(-1)).toEqual(['1980-02-29'])
      await view.setProps({ disabled: true })
      await view.get('[aria-label="Open calendar"]').trigger('click')
      expect(view.find('[role="dialog"]').exists()).toBe(false)
      expect(view.get('input').attributes('disabled')).toBeDefined()
    } finally { view.unmount() }
  })

  it('blocks months outside the allowed years and dates, and a jump never saves a day', async () => {
    const view = await show({ props: { modelValue: '2026-12-17', min: '2026-04-14', max: '2027-08-20' } })
    try {
      const heading = () => view.get('button[aria-expanded]:not([aria-haspopup])')
      await heading().trigger('click')
      const yearField = view.get('input[inputmode=numeric]')
      await yearField.setValue('2025')
      expect(yearField.attributes('aria-invalid')).toBe('true')
      expect(view.get('[aria-label="Months"]').findAll('button').every(b => b.attributes('disabled') !== undefined)).toBe(true)
      await yearField.setValue('2027')
      expect(view.get('button[aria-label="September"]').attributes('disabled')).toBeDefined()
      expect(view.get('button[aria-label="August"]').attributes('disabled')).toBeUndefined()
      await view.get('button[aria-label="August"]').trigger('click')
      await flushPromises()
      expect(view.get('[role=grid]').attributes('aria-label')).toBe('August 2027')
      expect(document.activeElement).toBe(view.get('[data-current-day]').element)
      expect(view.emitted('update:modelValue')).toBeUndefined()
      expect(view.get<HTMLInputElement>('input[type=date]').element.value).toBe('2026-12-17')
    } finally { view.unmount() }
  })

  it('Escape leaves the jump view first, restores focus, and does not apply an unfinished year', async () => {
    const view = await show({ props: { modelValue: '2028-03-15' } })
    try {
      const heading = () => view.get('button[aria-expanded]:not([aria-haspopup])')
      await heading().trigger('click')
      const yearField = view.get('input[inputmode=numeric]')
      await yearField.setValue('196')
      expect(view.get('button[aria-label="March"]').attributes('disabled')).toBeDefined()
      await yearField.trigger('keydown', { key: 'Escape' })
      await flushPromises()
      expect(view.get('[role=grid]').attributes('aria-label')).toBe('March 2028')
      expect(document.activeElement).toBe(heading().element)
      await heading().trigger('keydown', { key: 'Escape' })
      await flushPromises()
      expect(view.find('[role=dialog]').exists()).toBe(false)
      expect(document.activeElement).toBe(view.get('button[aria-haspopup=dialog]').element)
      expect(view.emitted('update:modelValue')).toBeUndefined()
    } finally { view.unmount() }
  })

  it('opens on a touch anywhere on the date field and dismisses on outside pointer interaction', async () => {
    const view = mount(DatePickerField, { attachTo: document.body, props: { modelValue: '2026-12-17' } })
    try {
      const touch = new Event('pointerdown', { bubbles: true, cancelable: true })
      Object.defineProperty(touch, 'pointerType', { value: 'touch' })
      view.get('input').element.dispatchEvent(touch)
      await flushPromises()
      expect(touch.defaultPrevented).toBe(true)
      expect(view.find('[role="dialog"]').exists()).toBe(true)
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      await flushPromises()
      expect(view.find('[role="dialog"]').exists()).toBe(false)
      expect(view.emitted('update:modelValue')).toBeUndefined()
    } finally { view.unmount() }
  })

  it('clears and chooses today without altering native input behavior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 12))
    const view = await show({ props: { modelValue: '2026-12-17' } })
    try {
      expect(view.get('button[aria-current="date"]').text()).toBe('19')
      await view.findAll('button').find(button => button.text() === 'Clear')!.trigger('click')
      expect(view.emitted('update:modelValue')).toEqual([['']])
      await view.get('[aria-label="Open calendar"]').trigger('click')
      await flushPromises()
      await view.findAll('button').find(button => button.text() === 'Today')!.trigger('click')
      expect(view.emitted('update:modelValue')).toEqual([[''], ['2026-12-19']])
    } finally { view.unmount(); vi.useRealTimers() }
  })
})
