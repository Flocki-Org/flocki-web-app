import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PersonAvatar from './PersonAvatar.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'

vi.mock('@/imageUtils', () => ({
  getPersonImageUrl: (person?: { profileImage?: { id: number } }) => person?.profileImage ? '/images/' + person.profileImage.id : '',
}))

describe('Flocki avatars', () => {
  it('uses the preferred first name and final surname when a photo is missing', () => {
    const view = mount(PersonAvatar, { props: { person: { firstName: 'Elizabeth', preferredName: 'Liz', lastName: 'van Wyk' } } })
    expect(view.text()).toBe('LW')
    expect(view.find('img').exists()).toBe(false)
    expect(view.attributes('aria-hidden')).toBe('true')
  })

  it('keeps the Attendance colour for the same person and varies it for different people', async () => {
    const register = mount(AvatarBadge, { props: { name: 'Liz van Wyk', identity: 42 } })
    const directory = mount(PersonAvatar, { props: { person: { name: 'Liz van Wyk', id: 42 } } })
    const colour = (view: typeof register) => view.element.style.backgroundColor
    const initial = colour(register)
    expect(colour(directory)).toBe(initial)
    await register.setProps({ name: 'Elizabeth van Wyk', identity: '42' })
    expect(colour(register)).toBe(initial)
    await register.setProps({ name: 'Jamie Lee', identity: 43 })
    expect(colour(register)).not.toBe(initial)
  })

  it('handles blank and international names', async () => {
    const view = mount(AvatarBadge, { props: { name: '   Élodie  Noël   ' } })
    expect(view.text()).toBe('ÉN')
    await view.setProps({ name: '  ' })
    expect(view.text()).toBe('·')
  })

  it('keeps real photos and leaves initials behind if the photo fails', () => {
    const view = mount(PersonAvatar, {
      props: { person: { name: 'Jamie Lee', profileImage: { id: 6 } } },
      global: { stubs: { CachedImage: true } },
    })
    const image = view.getComponent({ name: 'CachedImage' })
    expect(image.props('src')).toBe('/images/6')
    image.vm.$emit('error')
    expect(view.emitted('error')).toHaveLength(1)
    expect(view.text()).toBe('JL')
  })
})
