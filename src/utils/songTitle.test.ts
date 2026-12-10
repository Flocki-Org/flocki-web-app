import { expect, test } from 'vitest'
import { songTitle } from './songTitle'

test('shows a secondary name in brackets beside the song title', () => {
  expect(songTitle({ name: 'Morning Hymn', secondaryName: ' New Every Morning ' })).toBe('Morning Hymn (New Every Morning)')
})

test('does not show empty brackets when there is no secondary name', () => {
  expect(songTitle({ name: 'Morning Hymn', secondaryName: ' ' })).toBe('Morning Hymn')
  expect(songTitle({ name: 'Morning Hymn', secondaryName: null })).toBe('Morning Hymn')
})
