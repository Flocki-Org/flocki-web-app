import { describe, expect, it } from 'vitest'
import { degrees, PDFDict, PDFName, PDFDocument } from 'pdf-lib'
import { composeSongBooklet, recipientNotice } from './songBookletPdf'
import { bookletEntries, selectBookletSheet } from './songBooklet'

async function fixture(count: number, name: string, rotation = 0) {
  const pdf = await PDFDocument.create()
  for (let n = 1; n <= count; n++) {
    const page = pdf.addPage([612, 792])
    page.setRotation(degrees(rotation))
    page.drawText(`${name} PAGE ${n}`, { x: 30, y: 740, size: 18 })
    page.drawText('ORIGINAL COPYRIGHT FOOTER', { x: 30, y: 2, size: 9 })
  }
  return new Uint8Array(await pdf.save()).buffer
}

describe('song booklets', () => {
  it('starts multi-page songs on odd pages and uses empty right pages for one-page songs', async () => {
    const bytes = await composeSongBooklet(await Promise.all([
      fixture(1, 'FIRST'), fixture(3, 'SECOND'), fixture(1, 'THIRD'), fixture(2, 'FOURTH', 90),
    ]), 'Sample')
    const result = await PDFDocument.load(bytes)
    expect(result.getPageCount()).toBe(8)
    expect(result.getTitle()).toBe('Sample')
    // Blank page 2 has only the notice (no embedded source XObject).
    const counts = result.getPages().map(p => (p.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.keys().length ?? 0) > 0)
    expect(counts).toEqual([true, false, true, true, true, true, true, true])
    expect(recipientNotice).toContain('Please do not print, copy, or forward')
  })
  it('pads after a three-page song if the next song is also multi-page', async () => {
    const result = await PDFDocument.load(await composeSongBooklet(
      [await fixture(3, 'FIRST'), await fixture(2, 'SECOND')], 'Pad test',
    ))
    expect(result.getPageCount()).toBe(6)
  })
  it('keeps service order and flags items without library references', () => {
    expect(bookletEntries([
      { itemType: 'song', songId: 2, songName: 'Second song', songKey: 'D' },
      { itemType: 'prayer' }, { itemType: 'song', title: 'Unlinked title' },
    ])).toEqual([{ id: 2, title: 'Second song', key: 'D' }, { id: undefined, title: 'Unlinked title', key: undefined }])
  })
  it('matches the selected key and never substitutes a different chart', () => {
    const sheets = [{ id: 1, type: 'GUITAR' as const, sheetKey: 'F#' }, { id: 2, type: 'LYRICS' as const, sheetKey: 'F#' }]
    expect(selectBookletSheet(sheets, 'GUITAR', 'F♯')?.id).toBe(1)
    expect(selectBookletSheet(sheets, 'GUITAR', 'G')).toBeUndefined()
    expect(selectBookletSheet(sheets, 'LYRICS', 'G')?.id).toBe(2)
  })
})
