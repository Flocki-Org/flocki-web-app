import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import ApexLanding from './ApexLanding.vue'

it('describes Flocki and the church address without a login form', () => {
  const view = mount(ApexLanding)
  expect(view.text()).toContain('A church workspace')
  expect(view.text()).toContain('people, worship, services, rotas, and the church website')
  expect(view.text()).toContain('citychurch.flocki.cloud')
  expect(view.find('form').exists()).toBe(false)
  expect(view.find('input').exists()).toBe(false)
})
