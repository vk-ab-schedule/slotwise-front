import { expect, it } from 'vitest'
import { pendingRequestEventIds } from './pendingEvents'

it('marks a placement until all requests affecting it have been decided', () => {
  const period = {
    startsAt: '2026-12-19T10:00:00Z',
    endsAt: '2026-12-19T11:00:00Z',
    affectedEvents: [{ eventId: 7, title: 'Консультация', startsAt: '2026-12-19T10:00:00Z', endsAt: '2026-12-19T10:30:00Z' }],
  }
  const first = { status: 'PENDING', period } as const
  const second = { status: 'PENDING', period } as const
  expect([...pendingRequestEventIds([first, second])]).toEqual([7])
  expect([...pendingRequestEventIds([{ ...first, status: 'ACCEPTED' }, second])]).toEqual([7])
  expect([...pendingRequestEventIds([{ ...first, status: 'ACCEPTED' }, { ...second, status: 'REJECTED' }])]).toEqual([])
})
