import { localDate, localTime } from '../availability/time'
import { minutes } from './calendarLayout'
import type { Assignment, AssignmentCandidate } from './model'

export function alternativePlacements(candidates: AssignmentCandidate[], assignment: Assignment) {
  const startsAt = assignment.startsAt === null ? null : Date.parse(assignment.startsAt)
  return candidates.filter(candidate => candidate.roomId !== assignment.room?.id || Date.parse(candidate.startsAt) !== startsAt)
}

export function candidateStartsByDay(candidates: AssignmentCandidate[], roomId: number | undefined, zone: string) {
  const days = new Map<string, Map<number, AssignmentCandidate[]>>()
  for (const candidate of candidates) {
    if (candidate.roomId !== roomId) continue
    const day = localDate(candidate.startsAt, zone)
    const start = minutes(localTime(candidate.startsAt, zone))
    const starts = days.get(day) ?? new Map<number, AssignmentCandidate[]>()
    // Both instants in a repeated local hour must remain available.
    starts.set(start, [...(starts.get(start) ?? []), candidate])
    days.set(day, starts)
  }
  return days
}
