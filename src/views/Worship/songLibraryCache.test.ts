import { afterEach, expect, test } from 'vitest'
import { clearLibrarySnapshot, getLibrarySnapshot, setLibrarySnapshot, settleLibraryUsage, updateCachedSong } from './songLibraryCache'

const row = { id: 5, name: 'Original', songKey: 'D' }
const key = JSON.stringify(['search', 2, 'name', 'desc'])
afterEach(clearLibrarySnapshot)

test('restores the same page, query and ordering without a network load', () => {
  setLibrarySnapshot({ key, songs: [row], usage: {}, page: 2, pages: 4 })
  expect(getLibrarySnapshot('different query')).toBeUndefined()
  expect(getLibrarySnapshot(key)).toMatchObject({ songs: [row], page: 2, pages: 4 })
  clearLibrarySnapshot()
  expect(getLibrarySnapshot(key)).toBeUndefined()
})

test('merges a saved edit immediately and keeps usage when its pending request settles', async () => {
  const usage = { 5: { songId: 5, lastUsed: '2026-12-06', timesUsedLast3Months: 1 } }
  const usagePending = Promise.resolve(usage)
  setLibrarySnapshot({ key, songs: [row], usage: {}, page: 2, pages: 4, usagePending })
  updateCachedSong({ id: 5, name: 'Edited' })
  expect(getLibrarySnapshot(key)).toMatchObject({ songs: [{ ...row, name: 'Edited' }], dirty: true })
  settleLibraryUsage(key, usagePending, await usagePending)
  expect(getLibrarySnapshot(key)).toMatchObject({ songs: [{ ...row, name: 'Edited' }], dirty: true, usage })
})

test('a late summary cannot update another list result', async () => {
  const usage = { 5: { songId: 5, lastUsed: '2026-12-06', timesUsedLast3Months: 1 } }
  const usagePending = Promise.resolve(usage)
  setLibrarySnapshot({ key, songs: [row], usage: {}, page: 2, pages: 4, usagePending })
  setLibrarySnapshot({ key, songs: [row], usage: {}, page: 2, pages: 4 })
  settleLibraryUsage(key, usagePending, await usagePending)
  expect(getLibrarySnapshot(key)?.usage).toEqual({})
})
