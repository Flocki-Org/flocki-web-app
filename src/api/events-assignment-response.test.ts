import { describe, expect, it } from 'vitest'
import { currentAssignmentResponse, itemPayload, planItemPayload, serviceItemAssignee, type PlanItem } from './events'

describe('service-plan preparation payload', () => {
  it('keeps cues but omits recorded responses when saving a template', () => {
    const reading: PlanItem = {
      itemType: 'reading',
      personName: 'Reader',
      leaderCue: '  Pause after the reading.  ',
      assignmentResponse: { status: 'confirmed', note: 'Received.', assignee: { personId: null, personName: 'Reader', groupId: null } },
    }
    expect(planItemPayload(reading).assignmentResponse?.status).toBe('confirmed')
    expect(itemPayload(reading)).not.toHaveProperty('assignmentResponse')
    expect(itemPayload(reading).leaderCue).toBe('Pause after the reading.')
    expect(currentAssignmentResponse({ ...reading, personName: 'New reader' })).toBeNull()
  })

  it('drops a response when an inherited or explicit worship assignment changes', () => {
    const song: PlanItem = {
      itemType: 'song',
      assignmentResponse: { status: 'question', note: '  Which key?  ', assignee: { personId: null, personName: null, groupId: 8 } },
    }
    expect(planItemPayload(song, 8).assignmentResponse?.note).toBe('Which key?')
    expect(planItemPayload(song, 42).assignmentResponse).toBeNull()
    expect(planItemPayload({ ...song, assignedGroupId: 8 }, 42).assignmentResponse?.status).toBe('question')
    expect(serviceItemAssignee({ ...song, skipWorshipTeamDefault: true }, 8)).toBeNull()
  })
})
