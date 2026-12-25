import { api } from '../api/client'
import type { Schema } from '../management/types'

const requestsPath = '/api/sessions/{id}/change-requests'

function readRequest(request: Schema['ChangeRequestResponse']) {
  const { id, sessionId, version } = request
  if (id === undefined || sessionId === undefined || version === undefined) {
    throw new Error('В ответе API отсутствуют номер или версия запроса.')
  }
  return { ...request, id, sessionId, version }
}

export type ChangeRequest = ReturnType<typeof readRequest>

export const changeRequests = {
  list: async (id: number) => (await api('get', requestsPath, { path: { id } })).map(readRequest),
  preview: (id: number, body: Schema['ChangeRequestInput']) =>
    api('post', '/api/sessions/{id}/change-requests/preview', { path: { id }, body }),
  create: async (id: number, body: Schema['ChangeRequestSubmission']) =>
    readRequest(await api('post', requestsPath, { path: { id }, body })),
  decide: async (id: number, requestId: number, body: Schema['ChangeRequestDecision']) =>
    readRequest(await api('patch', '/api/sessions/{id}/change-requests/{requestId}', { path: { id, requestId }, body })),
}
