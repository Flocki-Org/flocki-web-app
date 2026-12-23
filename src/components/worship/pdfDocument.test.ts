import { describe, expect, it } from 'vitest'
import { clampZoom, stepZoom, zoomSteps } from './pdfDocument'

describe('PDF viewer zoom', () => {
  it('steps through the available zoom levels', () => {
    expect(stepZoom(1, 1)).toBe(1.25)
    expect(stepZoom(1, -1)).toBe(0.75)
  })

  it('stays within the zoom range', () => {
    expect(stepZoom(zoomSteps[0], -1)).toBe(zoomSteps[0])
    expect(stepZoom(zoomSteps[zoomSteps.length - 1], 1)).toBe(zoomSteps[zoomSteps.length - 1])
    expect(clampZoom(0.2)).toBe(0.75)
    expect(clampZoom(4)).toBe(2)
  })
})
