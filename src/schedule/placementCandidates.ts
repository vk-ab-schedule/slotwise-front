import { localDate, localTime, parseLocalDateTime } from '../availability/time'
import { minutes } from './calendarLayout'
import type { Assignment, AssignmentCandidate } from './model'

export function dropMinute(offset: number, hourHeight: number, firstHour: number, endHour: number) {
  const minutesPerSlot = 5
  const slot = Math.floor(offset / hourHeight * (60 / minutesPerSlot))
  const start = firstHour * 60 + slot * minutesPerSlot
  return Math.max(firstHour * 60, Math.min(endHour * 60 - minutesPerSlot, start))
}

export function dropStart(day: string, minute: number, zone: string) {
  const hour = String(Math.floor(minute / 60)).padStart(2, '0')
  const remainder = String(minute % 60).padStart(2, '0')
  return parseLocalDateTime(`${day}T${hour}:${remainder}`, zone)
}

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
