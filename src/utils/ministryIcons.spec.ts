import { expect, it } from 'vitest'
import { defaultMinistryIcon, effectiveMinistryIcon, ministryIcon } from './ministryIcons'

it('assigns distinct recognised default icons to all fourteen built-in ministry types', () => {
  const types = ['eldership', 'diaconate', 'service-leading', 'corporate-bible-reading', 'preaching', 'worship',
    'hospitality', 'bible-study', 'ushers', 'childrens-ministry', 'youth', 'prayer', 'outreach', 'maintenance']
  const defaults = types.map(defaultMinistryIcon)
  expect(new Set(defaults).size).toBe(types.length)
  expect(defaults.every(icon => ministryIcon(icon))).toBe(true)
  expect(defaultMinistryIcon('worship')).toBe('music')
  expect(defaultMinistryIcon('maintenance')).toBe('wrench')
  expect(defaultMinistryIcon('custom:unknown')).toBe('people')
  expect(defaultMinistryIcon('constructor')).toBe('people')
  expect(effectiveMinistryIcon('heart', 'worship')).toBe('heart')
  expect(effectiveMinistryIcon('invalid', 'hospitality')).toBe('coffee')
})
