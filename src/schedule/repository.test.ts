import { expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { publishedVariant } from './demoFixtures'
import { previewAssignmentPlacement, unlockAssignment } from './repository'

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

it('checks a drop without saving and keeps the original commission', async () => {
  vi.mocked(api).mockClear()
  const assignment = { ...publishedVariant.assignments[2], version: 5 }
  const startsAt = '2026-06-15T07:10:00.000Z'
  await previewAssignmentPlacement(17, 7, assignment, { startsAt, roomId: 2 })
  expect(api).toHaveBeenCalledExactlyOnceWith('patch', '/api/variants/{id}/assignments/{eventId}', {
    path: { id: 17, eventId: assignment.eventId },
    query: { dryRun: true },
    body: {
      expectedVariantVersion: 7,
      expectedAssignmentVersion: 5,
      status: 'ASSIGNED',
      startsAt,
      endsAt: '2026-06-15T07:40:00.000Z',
      roomId: 2,
      commissionMembers: [{ accountId: 5, chair: true }],
      locked: false,
    },
  })
})
