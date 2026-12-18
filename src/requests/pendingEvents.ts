import type { ChangeRequest } from './repository'

export function pendingRequestEventIds(requests: readonly Pick<ChangeRequest, 'status' | 'period'>[] = []) {
  const eventIds = new Set<number>()
  for (const request of requests) {
    if (request.status !== 'PENDING') continue
    for (const { eventId } of request.period.affectedEvents) {
      if (eventId !== undefined) eventIds.add(eventId)
    }
  }
  return eventIds
}
