import { mount } from '@vue/test-utils'
import { describe, expect, it, vi, type Mock } from 'vitest'
import SongLabelReport from './SongLabelReport.vue'
import PlannerSongReasons from './PlannerSongReasons.vue'

const classification = {
  themes: ['Grace'],
  tags: ['Grace'],
  scriptureReferences: ['John 10:27-29'],
  labelReasons: [
    { kind: 'themes' as const, label: 'grace', reason: 'Salvation is received, not earned.', needsReview: false },
    { kind: 'scripture_references' as const, label: 'John 10:27–29', reason: 'Christ holds his people securely.',
      connection: 'clear_allusion' as const, needsReview: false },
  ],
}

describe('song label reasons', () => {
  it('keeps categories separate and matches normalized Scripture ranges', () => {
    const view = mount(SongLabelReport, { props: { classification } })
    expect(view.findAll('dd').map(row => row.text())).toEqual([
      'Salvation is received, not earned.', 'No reason added yet.', 'Christ holds his people securely.',
    ])
    expect(view.text()).toContain('Clear allusion')
  })

  it('only loads planner reasons on opening, not when rendering the picker', async () => {
    const get: Mock = vi.fn().mockResolvedValue({ data: classification })
    const view = mount(PlannerSongReasons, { props: { songId: 42 }, global: { provide: { axios: { get } } } })
    expect(get).not.toHaveBeenCalled()
    const details = view.get('details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('toggle')
    expect(get).toHaveBeenCalledWith('/song/42')
    await vi.waitFor(() => expect(view.text()).toContain('Clear allusion'))
  })
})
