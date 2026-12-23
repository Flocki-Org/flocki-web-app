import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ServicePlanReadiness from './ServicePlanReadiness.vue'
import { findChartGaps, findPlanGaps, type ReadinessItem } from './servicePlanReadiness'
import type { SheetType } from '@/components/worship/songSheets'

const reading: ReadinessItem = { editorId: 1, itemType: 'reading', scriptureReference: 'Psalm 23' }
const song: ReadinessItem = { editorId: 2, itemType: 'song', songId: 9, songName: 'Amazing Grace', songKey: ' B♭ ' }
const chart = (type: SheetType, sheetKey: string) => ({ id: 1, type, sheetKey, mediaItem: { id: 5 } })

describe('service plan readiness', () => {
  it('flags genuinely blank songs and unassigned readings, with the current item order', () => {
    expect(findPlanGaps([
      { ...reading, personName: ' Guest reader ' },
      { ...reading, editorId: 8, assignedGroupId: 18 },
      { ...reading, editorId: 9 },
      { editorId: 10, itemType: 'call_to_worship_reading', scriptureReference: 'Psalm 100' },
      { ...song, editorId: 7, songId: null, title: 'A spoken hymn' },
      { ...song, songId: null, title: ' ' },
    ]).map(gap => [gap.id, gap.position])).toEqual([[9, 3], [10, 4], [2, 6]])
  })

  it('checks the selected key and attached media without treating rejected lookups as missing charts', () => {
    const piano = { ...chart('PIANO', 'Bb'), mediaItem: null }
    const available = { songKey: 'C', sheets: [chart('GUITAR', 'bb'), chart('LEAD', 'C'), piano, chart('LYRICS', 'Bb')] }
    expect(findChartGaps([song], new Map())).toEqual([])
    expect(findChartGaps([song], new Map([[9, {
      projected: true, sheets: [{ type: 'GUITAR', sheetKey: 'Bb' }],
    }]]))[0]?.message).toBe('No usable chart in B♭: Lead, Piano.')
    expect(findChartGaps([song], new Map([[9, available]]))[0]?.message).toBe('No usable chart in B♭: Lead, Piano.')
    expect(findChartGaps([{ ...song, songKey: null }], new Map([[9, available]]))[0]?.message).toBe('No usable chart in C: Guitar, Piano.')
  })

  it('uses the one-chart fallback without a key and checks repeated songs independently by key', () => {
    const sheets = (['GUITAR', 'LEAD', 'PIANO'] as const).map(type => chart(type, 'C'))
    const otherRow = { ...song, editorId: 3, songKey: 'D' }
    expect(findChartGaps([{ ...song, songKey: null }, otherRow], new Map([[9, { sheets }]])).map(gap => gap.id)).toEqual([3])
  })

  it('checks charts only when opened, deduplicates requests, and reports load failures separately', async () => {
    const otherRow = { ...song, editorId: 3, songKey: 'D' }
    const request = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: { sheets: [] } })
    const wrapper = mount(ServicePlanReadiness, { props: { items: [reading, song, otherRow], planningPath: '/plan-lookup' }, global: { provide: { axios: { get: request } } } })
    expect(wrapper.text()).toContain('1 item to review')
    expect(request).not.toHaveBeenCalled()

    const details = wrapper.get('details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('toggle')
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Couldn’t check charts for 1 song.')
    expect(wrapper.text()).not.toContain('No usable chart')

    await wrapper.get('button[aria-label="Edit item 1: Psalm 23"]').trigger('click')
    expect(wrapper.emitted('edit-item')).toEqual([[1]])
    const retry = wrapper.findAll('button').find(button => button.text() === 'Retry')
    await retry?.trigger('click')
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('No usable chart in B♭')
    expect(wrapper.text()).toContain('No usable chart in D')
    expect(wrapper.text()).not.toContain('Couldn’t check charts')
    wrapper.unmount()
  })

  it('limits simultaneous lookups and aborts pending work on close', async () => {
    const resolutions: Array<() => void> = []
    const request = vi.fn(() => new Promise(resolve => { resolutions.push(() => resolve({ data: { sheets: [] } })) }))
    const items = Array.from({ length: 6 }, (_, index) => ({ ...song, editorId: index, songId: index + 1 }))
    const wrapper = mount(ServicePlanReadiness, { props: { items, planningPath: '/plan-lookup' }, global: { provide: { axios: { get: request } } } })
    const details = wrapper.get('details')
    const el = details.element as HTMLDetailsElement
    el.open = true
    await details.trigger('toggle')
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(3)
    resolutions[0]?.()
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(4)
    el.open = false
    await details.trigger('toggle')
    await flushPromises()
    expect(request).toHaveBeenLastCalledWith('/plan-lookup/song-charts/4', expect.objectContaining({ signal: expect.objectContaining({ aborted: true }) }))
    resolutions.slice(1).forEach(resolve => resolve())
    await flushPromises()
    expect(request).toHaveBeenCalledTimes(4)
    wrapper.unmount()
  })
})
