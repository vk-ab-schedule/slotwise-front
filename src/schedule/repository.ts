import { api } from '../api/client'
import { hasStatus } from '../api/errors'
import { isMockMode } from '../api/mode'
import { loadPages } from '../api/page'
import { authStore } from '../auth/authStore'
import { getRules } from '../management/rules'
import type { Schema } from '../management/types'
import { scheduleDemo } from './demoRepository'
import type { Assignment, SolveRequest } from './model'

const getJob = (id: number) => api('get', '/api/jobs/{id}', { path: { id } })
const jobKey = (id: number) => `slotwise-api-job:${authStore.user?.id}:${id}`

const scheduleApi = {
  listSessions: () => loadPages(page => api('get', '/api/sessions', { query: { page, size: 100 } })),
  async getSession(id: number) {
    const [session, rules] = await Promise.all([api('get', '/api/sessions/{id}', { path: { id } }), getRules(id)])
    return { session, rules }
  },
  listSolvers: () => api('get', '/api/solvers', {}),
  precheck: (id: number, expectedInputVersion: number) =>
    api('post', '/api/sessions/{id}/precheck', { path: { id }, body: { expectedInputVersion } }),
  async startJob(id: number, body: SolveRequest) {
    const key = jobKey(id)
    const job = await api('post', '/api/sessions/{id}/solve', { path: { id }, body })
    sessionStorage.setItem(key, String(job.id))
    return job
  },
  getJob,
  async latestJob(id: number) {
    // The backend exposes lookup by job ID. Keep the ID across reloads of this tab.
    const key = jobKey(id)
    const jobId = Number(sessionStorage.getItem(key))
    if (!Number.isSafeInteger(jobId) || jobId < 1) return null
    try {
      const job = await getJob(jobId)
      if (job.sessionId === id) return job
    } catch (error) {
      if (!hasStatus(error, 404)) throw error
    }
    sessionStorage.removeItem(key)
    return null
  },
  listVariants: (id: number) =>
    loadPages(page => api('get', '/api/sessions/{id}/variants', { path: { id }, query: { page, size: 100 } })),
  getVariant: (id: number) => api('get', '/api/variants/{id}', { path: { id } }),
  personalSchedule: (from: string, to: string) => api('get', '/api/me/schedule', { query: { from, to } }),
} satisfies typeof scheduleDemo

export const scheduleRepository = isMockMode() ? scheduleDemo : scheduleApi

export async function getRescheduleAffected(id: number, eventIds: number[]) {
  const { inputVersion, affectedEventIds, pinnedEventIds, issues, lockedConflicts } =
    await api('get', '/api/variants/{id}/reschedule/affected', { path: { id }, query: { eventIds } })
  if (inputVersion === undefined || !affectedEventIds || !pinnedEventIds || !issues || !lockedConflicts) {
    throw new Error('Сервер вернул неполные данные для предпросмотра перестроения.')
  }
  return { inputVersion, affectedEventIds, pinnedEventIds, issues, lockedConflicts }
}

export async function startReschedule(sessionId: number, id: number, body: Schema['RescheduleRequest']) {
  const job = await api('post', '/api/variants/{id}/reschedule', { path: { id }, body })
  sessionStorage.setItem(jobKey(sessionId), String(job.id))
  return job
}

export const getVariantDiff = (id: number, base: number) =>
  api('get', '/api/variants/{id}/diff', { path: { id }, query: { base } })

export const publishVariant = (id: number, body: Schema['PublishVariantRequest']) =>
  api('post', '/api/variants/{id}/publish', { path: { id }, body })

export const updateAssignment = (id: number, eventId: number, body: Schema['AssignmentUpdateRequest'], dryRun: boolean) =>
  api('patch', '/api/variants/{id}/assignments/{eventId}', { path: { id, eventId }, query: { dryRun }, body })

export const listAssignmentCandidates = (id: number, eventId: number) =>
  api('get', '/api/variants/{id}/assignments/{eventId}/candidates', { path: { id, eventId } })

export const getAssignmentEvent = (id: number, eventId: number) =>
  api('get', '/api/sessions/{id}/events/{eventId}', { path: { id, eventId } })

export const previewAssignmentPlacement = (variantId: number, variantVersion: number, assignment: Assignment,
  { startsAt, roomId }: Schema['AssignmentCandidate']) =>
  updateAssignment(variantId, assignment.eventId, {
    expectedVariantVersion: variantVersion,
    expectedAssignmentVersion: assignment.version,
    status: 'ASSIGNED',
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + assignment.durationMinutes * 60_000).toISOString(),
    roomId,
    commissionMembers: assignment.commissionMembers.map(({ accountId, chair }) => ({ accountId, chair })),
    locked: assignment.locked,
  }, true)

export const unlockAssignment = (variantId: number, variantVersion: number, assignment: Assignment) =>
  updateAssignment(variantId, assignment.eventId, {
    expectedVariantVersion: variantVersion,
    expectedAssignmentVersion: assignment.version,
    status: assignment.status,
    startsAt: assignment.startsAt,
    endsAt: assignment.endsAt,
    roomId: assignment.room?.id ?? null,
    commissionMembers: assignment.commissionMembers.map(({ accountId, chair }) => ({ accountId, chair })),
    locked: false,
  }, false)
