import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ServiceSuggestionReasons from './ServiceSuggestionReasons.vue'

describe('ServiceSuggestionReasons', () => {
  it('renders only server-provided evidence in a collapsed disclosure', () => {
    const view = mount(ServiceSuggestionReasons, { props: {
      matches: [{ source: 'theme', kind: 'themes', label: 'Kingdom of God', reason: 'The chorus praises Christ as King.' },
        { source: 'passage', kind: 'scripture_references', label: 'Psalm 2:8', connection: 'clear_allusion' }],
    } })
    expect(view.get('summary').text()).toBe('View reasons')
    expect(view.get('details').attributes('open')).toBeUndefined()
    expect(view.get('ul').text()).toContain('Service theme · Theme match')
    expect(view.get('ul').text()).toContain('The chorus praises Christ as King.')
    expect(view.get('ul').text()).toContain('Sermon passage · Scripture match · Clear allusion')
    expect(view.get('ul').text()).not.toContain('Adoration')
  })

  it('does not offer a disclosure when no evidence is supplied', () => {
    expect(mount(ServiceSuggestionReasons).find('details').exists()).toBe(false)
  })
})
