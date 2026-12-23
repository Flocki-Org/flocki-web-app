import { describe, expect, it } from 'vitest'
import type { PlanItem } from '@/api/events'
import { applyServiceLeaderDefaults, skipServiceLeaderDefault } from './serviceLeaderDefaults'

const leader = { id: 3, name: 'Alex' }

function item(partial: Partial<PlanItem> & Pick<PlanItem, 'itemType'>): PlanItem {
  return { personId: null, personName: null, durationMinutes: 5, notes: null, scriptureReference: null, ...partial }
}

describe('applyServiceLeaderDefaults', () => {
  it('assigns unassigned leader items when the service leader is already set', () => {
    const items = [
      item({ itemType: 'call_to_worship_reading', title: 'Call to Worship' }),
      item({ itemType: 'reading' }),
      item({ itemType: 'notices' }),
      item({ itemType: 'communion' }),
      item({ itemType: 'offering' }),
      item({ itemType: 'prayer', title: 'Corporate prayer' }),
      item({ itemType: 'prayer', title: 'Opening prayer' }),
      item({ itemType: 'corporate_reading' }),
      item({ itemType: 'custom', title: 'Call to Worship' }),
    ]
    applyServiceLeaderDefaults(items, leader)
    expect(items.slice(0, 7).map(row => row.personId)).toEqual([3, 3, 3, 3, 3, 3, 3])
    expect(items.slice(0, 7).every(row => row.personDisplayName === 'Alex')).toBe(true)
    expect(items[7].personId).toBeNull()
    expect(items[8].personId).toBeNull()
  })

  it('defaults an item added after the leader is set', () => {
    const items = [item({ itemType: 'song', title: 'Doxology' })]
    applyServiceLeaderDefaults(items, leader)
    items.push(item({ itemType: 'notices' }))
    items.push(item({ itemType: 'prayer', title: 'Opening prayer' }))
    items.push(item({ itemType: 'call_to_worship_reading' }))
    applyServiceLeaderDefaults(items, leader)
    expect(items[0].personId).toBeNull()
    expect(items[1].personId).toBe(3)
    expect(items[2].personId).toBe(3)
    expect(items[3].personId).toBe(3)
  })

  it('leaves an item already assigned to someone else unchanged', () => {
    const items = [
      item({ itemType: 'reading', personId: 9, personDisplayName: 'Sam' }),
      item({ itemType: 'notices', personName: 'Guest host', personDisplayName: 'Guest host' }),
      item({ itemType: 'prayer', title: 'Corporate prayer', personId: 9, personDisplayName: 'Sam' }),
      item({ itemType: 'call_to_worship_reading', personId: 9, personDisplayName: 'Sam' }),
      item({ itemType: 'offering' }),
    ]
    applyServiceLeaderDefaults(items, leader)
    expect(items[0]).toMatchObject({ personId: 9, personDisplayName: 'Sam' })
    expect(items[1]).toMatchObject({ personId: null, personName: 'Guest host' })
    expect(items[2]).toMatchObject({ personId: 9, personDisplayName: 'Sam' })
    expect(items[3]).toMatchObject({ personId: 9, personDisplayName: 'Sam' })
    expect(items[4].personId).toBe(3)
  })

  it('does not restore the leader after the assignment is changed or cleared', () => {
    const items = [
      item({ itemType: 'prayer', title: 'Opening prayer', personId: 3, personDisplayName: 'Alex' }),
      item({ itemType: 'notices', personId: 3, personDisplayName: 'Alex' }),
      item({ itemType: 'call_to_worship_reading', personId: 3, personDisplayName: 'Alex' }),
    ]
    items[0].personId = 9
    items[0].personDisplayName = 'Sam'
    skipServiceLeaderDefault(items[0])
    items[1].personId = null
    items[1].personDisplayName = ''
    skipServiceLeaderDefault(items[1])
    items[2].personId = null
    items[2].personDisplayName = ''
    skipServiceLeaderDefault(items[2])
    applyServiceLeaderDefaults(items, leader)
    expect(items[0]).toMatchObject({ personId: 9, personDisplayName: 'Sam', skipLeaderDefault: true })
    expect(items[1]).toMatchObject({ personId: null, skipLeaderDefault: true })
    expect(items[2]).toMatchObject({ personId: null, skipLeaderDefault: true })
  })
})
