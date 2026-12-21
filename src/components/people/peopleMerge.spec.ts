import { describe, expect, it } from 'vitest'
import { buildMergeConfirm, initialChoices, parseMergePreview, unresolvedConflicts } from './peopleMerge'

const previewPayload = {
  token: 'a'.repeat(64),
  survivorId: 21,
  archivedId: 20,
  fields: [
    { name: 'first_name', survivor: 'Angela', archived: 'Angie', conflict: true, value: null },
    { name: 'last_name', survivor: 'Jones', archived: 'Jones', conflict: false, value: 'Jones' },
    { name: 'occupation', survivor: 'Nurse', archived: '', conflict: false, value: 'Nurse' },
    { name: 'title', survivor: null, archived: null, conflict: false, value: null },
  ],
  customFields: [
    { fieldId: 7, name: 'Campus', survivor: 'South', archived: 'North', conflict: true, value: null },
  ],
  emails: [
    { id: 5, email: 'angela@example.org', isPrimary: true, source: 'survivor' },
    { id: 6, email: 'angie@example.org', isPrimary: true, source: 'archived' },
  ],
  phones: [{ id: 9, number: '011 000 0001', phoneType: 'mobile', isPrimary: true }],
  addresses: [{ id: 3, streetNumber: '12', street: 'Main', city: 'Cape Town', isPrimary: true }],
  photos: [{ id: 4, imageId: 4 }, { id: 11, imageId: 11 }],
  socialLinks: [{ type: 'facebook', survivor: { id: 18, url: 'https://facebook.com/angela' }, archived: { id: 19, url: 'https://facebook.com/angie' }, conflict: true }],
  categories: [{ id: 1, name: 'Choir' }],
  serviceTypes: [],
  choicesRequired: ['first_name', '7', 'facebook'],
  effects: [],
  blockers: [],
}

describe('people merge comparison', () => {
  it('fills matching and one-sided values and leaves required conflicts unresolved', () => {
    const preview = parseMergePreview(previewPayload)!
    const choices = initialChoices(preview)
    expect(choices.fields.last_name).toBe('survivor')
    expect(choices.fields.occupation).toBe('survivor')
    expect(choices.fields.title).toBe('survivor')
    expect(choices.fields.first_name).toBeUndefined()
    expect(choices.customFields['7']).toBeUndefined()
    expect(unresolvedConflicts(preview, choices)).toBe(3)
    expect(choices.primaryEmailId).toBeNull()
    expect(choices.primaryPhoneId).toBe(9)
    expect(choices.photoIds).toEqual([4, 11])
  })

  it('sends survivor, archived, token, and survivor-or-archived choices', () => {
    const preview = parseMergePreview(previewPayload)!
    const choices = initialChoices(preview)
    choices.fields.first_name = 'archived'
    choices.customFields['7'] = 'survivor'
    choices.socialLinks.facebook = 18
    choices.primaryEmailId = 5
    const payload = buildMergeConfirm(preview, choices)
    expect(payload).toEqual({
      survivorId: 21,
      archivedId: 20,
      token: 'a'.repeat(64),
      choices: {
        fields: { last_name: 'survivor', occupation: 'survivor', title: 'survivor', first_name: 'archived' },
        customFields: { 7: 'survivor' },
        socialLinks: { facebook: 18 },
        primaryEmailId: 5,
        primaryPhoneId: 9,
        primaryAddressId: 3,
        photoIds: [4, 11],
      },
    })
  })
})
