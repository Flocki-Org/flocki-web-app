import { describe, expect, it } from 'vitest'
import type { Sermon } from '@/api/sermons'
import { httpsUrl, inviteCaption } from './sermonAdvert'

const sermon: Sermon = {
  id: 11, revision: 1, title: 'Assurance in Christ', passage: 'Romans 8:1', preacherName: 'Sam Taylor',
  hasImage: false, shareReady: true, canEdit: false, canViewPrivate: false, canEditPrivate: false, canManageLink: false,
  serviceNotes: 'INTERNAL ONLY', summary: 'Not part of the caption',
  service: { date: '2026-12-20', originalDate: '2026-12-13', seriesId: 1, title: 'Sunday', cancelled: false, startTime: '09:00:00' },
}
describe('sermon invitation', () => {
  it('uses public-facing fields and the actual service date', () => {
    const caption = inviteCaption(sermon, 'Demo Chapel', 'https://example.org/visit')
    expect(caption).toContain('Assurance in Christ')
    expect(caption).toContain('Sam Taylor')
    expect(caption).toContain('20 December 2026')
    expect(caption).toContain('https://example.org/visit')
    expect(caption).not.toContain('INTERNAL')
    expect(caption).not.toContain('/sermons/')
  })
  it('excludes cancelled service dates and unsafe links', () => {
    expect(inviteCaption({ ...sermon, service: { ...sermon.service!, cancelled: true } }, '', 'javascript:alert(1)')).not.toContain('December')
    expect(httpsUrl('https://example.org@wrong.example/')).toBe('')
  })
})
