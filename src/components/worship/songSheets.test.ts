import { describe, expect, it } from 'vitest'
import { groupSongSheets, sameSheetKey, sheetPath, type SongSheet } from './songSheets'

describe('song sheet previews', () => {
  const guitarC: SongSheet = { id: 1, type: 'GUITAR', sheetKey: 'C' }
  const guitarFs: SongSheet = { id: 2, type: 'GUITAR', sheetKey: 'F#' }
  const pianoFs: SongSheet = { id: 3, type: 'PIANO', sheetKey: 'F♯' }
  const leadD: SongSheet = { id: 4, type: 'LEAD', sheetKey: 'D' }
  const sheets = [guitarC, guitarFs, pianoFs, leadD]

  it('uses the default key independently for each sheet type', () => {
    expect(groupSongSheets(sheets, ' F# ')).toEqual([
      { type: 'GUITAR', preferred: guitarFs, others: [guitarC] },
      { type: 'LEAD', preferred: undefined, others: [leadD] },
      { type: 'PIANO', preferred: pianoFs, others: [] },
    ])
  })

  it('does not label another key as default', () => {
    expect(groupSongSheets([leadD], null)[0]?.preferred).toBeUndefined()
    expect(sameSheetKey('D', 'C')).toBe(false)
  })

  it('escapes sharp signs so the key is sent with the HTTP request', () => {
    expect(sheetPath(9, guitarFs)).toBe('/song_sheet/9/GUITAR/F%23')
  })
})
