import { expect, it } from 'vitest'
import { publishedVariant } from './demoFixtures'
import { alternativePlacements, candidateStartsByDay, dropMinute, dropStart } from './placementCandidates'

it('omits the original pair even if the server formats the instant differently', () => {
  const assignment = {
    ...publishedVariant.assignments[0],
    startsAt: '2026-06-15T06:00:00.000Z',
    room: { id: 1, name: '2426', building: null, online: false },
  }
  const sameTimeOtherRoom = { roomId: 2, startsAt: '2026-06-15T06:00:00Z' }
  const sameRoomOtherTime = { roomId: 1, startsAt: '2026-06-15T06:05:00Z' }
  expect(alternativePlacements([{ roomId: 1, startsAt: '2026-06-15T09:00:00+03:00' }, sameTimeOtherRoom, sameRoomOtherTime], assignment))
    .toEqual([sameTimeOtherRoom, sameRoomOtherTime])
})

it('places candidates on the local calendar day and filters by the chosen room', () => {
  const candidate = { roomId: 2, startsAt: '2026-06-14T22:15:00Z' }
  const days = candidateStartsByDay([candidate, { ...candidate, roomId: 1 }], 2, 'Europe/Moscow')
  expect(days).toEqual(new Map([['2026-06-15', new Map([[75, [candidate]]])]]))
})

it('keeps both instants of a repeated local start time', () => {
  const first = { roomId: 2, startsAt: '2026-10-25T00:15:00Z' }
  const second = { roomId: 2, startsAt: '2026-10-25T01:15:00Z' }
  const days = candidateStartsByDay([first, second], 2, 'Europe/Berlin')
  expect(days.get('2026-10-25')?.get(135)).toEqual([first, second])
})

it('maps a drop to the five-minute slot under the pointer in the session time zone', () => {
  expect(dropMinute(119, 120, 9, 17)).toBe(9 * 60 + 55)
  expect(dropMinute(120, 120, 9, 17)).toBe(10 * 60)
  expect(dropMinute(56, 56, 9, 17)).toBe(10 * 60)
  expect(dropMinute(8 * 120, 120, 9, 17)).toBe(16 * 60 + 55)
  expect(dropStart('2026-06-15', 10 * 60, 'Europe/Moscow')).toBe('2026-06-15T07:00:00.000Z')
  expect(dropStart('2026-03-29', 2 * 60 + 30, 'Europe/Berlin')).toBeNull()
})
