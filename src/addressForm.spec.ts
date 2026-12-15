import { expect, it } from 'vitest'
import { addressProblem, emptyAddress } from './addressForm'
it('rejects whitespace and partial postal details, but accepts a suburb with a country', () => {
  const draft = emptyAddress()
  expect(addressProblem({ ...draft, city: '  ', postalCode: '1682' })).toContain('Choose an address')
  expect(addressProblem({ ...draft, city: 'Midrand', country: '   ' })).toContain('country')
  expect(addressProblem({ ...draft, suburb: 'Glen Austin' })).toBe('')
  expect(emptyAddress('Namibia')).toMatchObject({ id: null, latitude: null, longitude: null, country: 'Namibia' })
})
