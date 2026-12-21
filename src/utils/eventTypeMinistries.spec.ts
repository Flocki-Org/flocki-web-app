import { expect, it } from 'vitest'
import { defaultMinistryKeysForType, isDefaultLink, ministryIdsOf } from './eventTypeMinistries'

it('keeps default links on ministry type keys, including preaching rather than a sermon ministry', () => {
  expect(defaultMinistryKeysForType('Sunday Service')).toContain('preaching')
  expect(defaultMinistryKeysForType('Sunday Service')).not.toContain('sermon')
  expect(isDefaultLink('Bible Study', 'bible-study')).toBe(true)
  expect(isDefaultLink('Ministry Gathering', 'worship')).toBe(false)
  expect(ministryIdsOf({ ministries: [{ id: 4 }] })).toEqual([4])
})
