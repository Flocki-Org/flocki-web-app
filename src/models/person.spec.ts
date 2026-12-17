import { createPinia, setActivePinia } from 'pinia'
import { createORM, useRepo } from 'pinia-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import Person, { genders, genderValue } from './Person'

describe('Person model', () => {
  beforeEach(() => {
    const pinia = createPinia().use(createORM())
    setActivePinia(pinia)
  })

  it('offers only male and female and leaves legacy values unset', () => {
    expect(genders).toEqual(['male', 'female'])
    expect(genderValue('Male')).toBe('male')
    expect(genderValue('Female')).toBe('female')
    expect(genderValue('unknown')).toBe('')
    expect(genderValue('other')).toBe('')
  })

  it('stores a person and builds the display name', () => {
    const person = useRepo(Person).save({
      id: 1,
      firstName: 'Ada',
      lastName: 'Lovelace',
      gender: 'female',
    })

    expect(person?.fullName).toBe('Ada Lovelace')
    expect(person?.displayName).toBe('Ada Lovelace')
    expect(person?.gender).toBe('Female')
  })

  it('uses the preferred name in the display name', () => {
    const person = useRepo(Person).save({
      id: 2,
      firstName: 'Ada',
      preferredName: 'Addie',
      lastName: 'Lovelace',
    })

    expect(person?.displayName).toBe('Addie Lovelace')
  })
})
