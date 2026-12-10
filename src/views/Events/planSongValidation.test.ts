import { describe, expect, it } from 'vitest'
import { missingSongNumbers } from './planSongValidation'

describe('plan song validation', () => {
  it('uses one-based running-order positions and ignores non-song items', () => {
    expect(missingSongNumbers([
      { itemType: 'prayer' },
      { itemType: 'song', title: 'Opening hymn' },
      { itemType: 'song', title: '  ' },
      { itemType: 'song', songId: 23 },
      { itemType: 'song' },
    ])).toEqual([3, 5])
  })
})
