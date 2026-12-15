import { describe, expect, it } from 'vitest'
import type { PlanItem } from '@/api/events'
import { durationBefore, movePlanBlock, sectionStarts, timingLabel } from './servicePlanLayout'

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
})
