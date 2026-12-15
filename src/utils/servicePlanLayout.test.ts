import { describe, expect, it } from 'vitest'
import type { PlanItem } from '@/api/events'
import { durationBefore, movePlanBlock, removePlanRow, sectionRangeEnd, sectionStarts, timingLabel } from './servicePlanLayout'

const offering: PlanItem = { itemType: 'offering', durationMinutes: 4, timingKey: 'offer' }
const concurrent: PlanItem = { itemType: 'song', title: 'All Sufficient Merit', durationMinutes: 5, duringItemKey: 'offer' }
const reading: PlanItem = { itemType: 'reading', durationMinutes: 3 }

describe('service plan layout', () => {
  it('starts the linked song at the offering and never adds its duration', () => {
    const rows = [reading, offering, concurrent, reading]
    expect(timingLabel(rows, concurrent)).toBe('During offering')
    expect(rows.map((_, index) => durationBefore(rows, index))).toEqual([0, 3, 3, 7])
  })
  it('moves a timed item with its song and never splits a simultaneous slot', () => {
    const rows = [offering, concurrent, reading]
    expect(movePlanBlock(rows, 0, 2).map(item => item.itemType)).toEqual(['reading', 'offering', 'song'])
    expect(movePlanBlock(rows, 2, 1).map(item => item.itemType)).toEqual(['reading', 'offering', 'song'])
    expect(movePlanBlock(rows, 1, 2)).toEqual(rows)
  })
  it('keeps a joined section contiguous when a row is moved in', () => {
    const opening = { ...reading, sectionId: 'opening', sectionTitle: 'Opening' }
    const rows = movePlanBlock([opening, opening, offering, concurrent], 2, 1)
    expect(rows.map(item => item.sectionId)).toEqual(['opening', 'opening', 'opening', 'opening'])
    expect(rows.map((_, index) => sectionStarts(rows, index))).toEqual([true, false, false, false])
  })
  it('allows a single ungrouped final row without claiming its neighbours', () => {
    const rows = [{ ...reading, sectionId: 'opening', sectionTitle: 'Opening' }, offering]
    expect(sectionRangeEnd(rows, 1, 1)).toBe(1)
    expect(sectionRangeEnd(rows, 0, 1)).toBeNull()
    expect(sectionRangeEnd(rows, 1, 2)).toBeNull()
  })
  it('includes simultaneous songs when grouping just the parent; they cannot be grouped alone', () => {
    const rows = [offering, concurrent, { ...reading, sectionId: 'next', sectionTitle: 'Next' }]
    expect(sectionRangeEnd(rows, 0, 0)).toBe(1)
    expect(sectionRangeEnd(rows, 1, 1)).toBeNull()
    expect(sectionRangeEnd(rows, 0, 2)).toBeNull()
  })
  it('removes only the intended row, keeping a simultaneous song and restoring its timed slot', () => {
    const rows = [offering, concurrent, reading]
    const result = removePlanRow(rows, 0)
    expect(result.map(item => item.itemType)).toEqual(['song', 'reading'])
    expect(result[0].duringItemKey).toBeNull()
    expect(durationBefore(result, 1)).toBe(5)
    expect(rows[1].duringItemKey).toBe('offer')
    expect(removePlanRow(rows, 1)).toEqual([offering, reading])
  })
})
