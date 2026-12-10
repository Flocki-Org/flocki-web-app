import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

export const recipientNotice = 'For the intended recipient only. Please do not print, copy, or forward this booklet.'
const width = 595.28
const height = 841.89
const strip = 30
const gutter = 12

export async function composeSongBooklet(songs: ArrayBuffer[], title: string) {
  const output = await PDFDocument.create()
  output.setTitle(title)
  const font = await output.embedFont(StandardFonts.Helvetica)
  function addPage() {
    const page = output.addPage([width, height])
    const size = 8
    page.drawText(recipientNotice, {
      x: (width - font.widthOfTextAtSize(recipientNotice, size)) / 2,
      y: 11, size, font, color: rgb(.25, .25, .25),
    })
    return page
  }
  for (const bytes of songs) {
    const source = await PDFDocument.load(bytes)
    const pages = source.getPages()
    if (!pages.length) throw new Error('A source PDF has no pages.')
    const needsSpacer = pages.length > 1 && output.getPageCount() % 2 === 1
    if (output.getPageCount() + pages.length + Number(needsSpacer) > 200) throw new Error('The booklet exceeds 200 pages.')
    if (needsSpacer) addPage()
    for (const page of pages) {
      // Use the whole original media box, including its existing footer.
      const { x, y, width: w, height: h } = page.getMediaBox()
      if (!(w > 0 && h > 0)) throw new Error('Invalid sheet dimensions.')
      const angle = ((page.getRotation().angle % 360) + 360) % 360
      const sideways = angle === 90 || angle === 270
      const boxW = sideways ? h : w
      const boxH = sideways ? w : h
      const scale = Math.min((width - 2 * gutter) / boxW, (height - strip - gutter) / boxH)
      const left = (width - boxW * scale) / 2
      const bottom = strip + (height - strip - gutter - boxH * scale) / 2
      const target = addPage()
      if (!page.node.Contents()) continue
      const original = await output.embedPage(page, { left: x, bottom: y, right: x + w, top: y + h })
      target.drawPage(original, {
        x: left + (angle === 180 || angle === 270 ? boxW * scale : 0),
        y: bottom + (angle === 90 || angle === 180 ? boxH * scale : 0),
        xScale: scale, yScale: scale, rotate: degrees(-angle),
      })
    }
  }
  if (!output.getPageCount()) throw new Error('No sheets to put in the booklet.')
  return output.save()
}
