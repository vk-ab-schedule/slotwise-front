import { expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { publishedVariant } from './demoFixtures'
import { unlockAssignment } from './repository'

vi.mock('../api/client', () => ({ api: vi.fn() }))

it('requests unlock with both versions and the original placement and commission', async () => {
  const assignment = { ...publishedVariant.assignments[2], locked: true, version: 5 }
  await unlockAssignment(17, 7, assignment)
  expect(api).toHaveBeenCalledExactlyOnceWith('patch', '/api/variants/{id}/assignments/{eventId}', {
    path: { id: 17, eventId: assignment.eventId },
    query: { dryRun: false },
    body: {
      expectedVariantVersion: 7,
      expectedAssignmentVersion: 5,
      status: 'ASSIGNED',
      startsAt: assignment.startsAt,
      endsAt: assignment.endsAt,
      roomId: assignment.room?.id,
      commissionMembers: [{ accountId: 5, chair: true }],
      locked: false,
    },
  })
})
