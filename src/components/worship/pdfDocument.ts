import type { PDFDocumentProxy } from 'pdfjs-dist'

let pdfjsReady: Promise<typeof import('pdfjs-dist')> | undefined

export const zoomSteps = [0.75, 1, 1.25, 1.5, 2] as const

export function clampZoom(value: number) {
  return Math.min(zoomSteps[zoomSteps.length - 1], Math.max(zoomSteps[0], value))
}

export function stepZoom(current: number, direction: 1 | -1) {
  const index = zoomSteps.findIndex(step => step >= current - 0.001)
  const from = index === -1 ? zoomSteps.length - 1 : index
  return zoomSteps[Math.min(zoomSteps.length - 1, Math.max(0, from + direction))]
}

export async function loadPdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, { default: workerSrc }]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
      return pdfjs
    })
  }
  return pdfjsReady
}

export async function openPdfDocument(data: ArrayBuffer) {
  const pdfjs = await loadPdfjs()
  const task = pdfjs.getDocument({ data })
  const pdf = await task.promise
  return {
    pdf,
    destroy: () => task.destroy().catch(() => {}),
  }
}

export async function renderPdfPage(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  cssWidth: number,
) {
  const page = await pdf.getPage(pageNumber)
  const native = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: cssWidth / native.width })
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.ceil(viewport.width * dpr)
  canvas.height = Math.ceil(viewport.height * dpr)
  canvas.style.width = `${Math.ceil(viewport.width)}px`
  canvas.style.height = `${Math.ceil(viewport.height)}px`
  await page.render({
    canvas,
    viewport,
    background: '#ffffff',
    transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
  }).promise
}

export async function renderPdfThumbnail(pdf: PDFDocumentProxy, maxWidth = 420, maxHeight = 560) {
  const page = await pdf.getPage(1)
  const native = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(maxWidth / native.width, maxHeight / native.height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  return canvas.toDataURL('image/webp', 0.9)
}
