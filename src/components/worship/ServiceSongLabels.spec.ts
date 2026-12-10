import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ServiceSongLabels from './ServiceSongLabels.vue'

describe('song picker labels', () => {
  it('promotes matching labels and keeps long lists behind an independent disclosure', () => {
    const view = mount(ServiceSongLabels, {
      props: { themes: ['Christ Alone', 'Incarnation', 'Assurance'], matchedThemes: ['Assurance'],
        tags: ['Easter'], scripture: ['Romans 8:1', 'John 10:27–29', 'Colossians 2:9'] },
    })
    expect(view.findAll('dt').slice(0, 3).map(term => term.text())).toEqual(['Themes', 'Tags', 'Scripture'])
    expect(view.find('dd').text()).toBe('Assurance · Christ Alone')
    expect(view.get('summary').text()).toBe('+2 more labels')
    expect(view.get('details').attributes('open')).toBeUndefined()
    expect(view.get('details').text()).toContain('Incarnation')
  })
  it('leaves unlabelled song results compact', () => {
    expect(mount(ServiceSongLabels).find('dl').exists()).toBe(false)
  })
})
