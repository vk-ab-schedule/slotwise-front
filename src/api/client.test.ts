import { beforeEach, expect, it, vi } from 'vitest'
import { api, readPersonalCalendar } from './client'

const http = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn() }))
vi.mock('axios', async importOriginal => {
  const { default: axios } = await importOriginal<typeof import('axios')>()
  return { default: { create: () => http, isAxiosError: axios.isAxiosError } }
})

const range = { from: '2026-06-14T21:00:00Z', to: '2026-06-21T21:00:00Z' }

beforeEach(() => { vi.resetAllMocks() })

it('returns the original iCalendar text for the authenticated week export', async () => {
  const calendar = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:10@slotwise\r\nSUMMARY:Защита\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
  http.get.mockResolvedValue({ headers: { 'content-type': 'text/calendar;charset=UTF-8' }, data: calendar })
  await expect(readPersonalCalendar(range)).resolves.toBe(calendar)
  expect(http.get).toHaveBeenCalledExactlyOnceWith('/api/me/schedule.ics', {
    params: range, headers: { Accept: 'text/calendar, application/problem+json' },
  })
})

it('distinguishes an empty calendar from a wrong-format response', async () => {
  http.get
    .mockResolvedValueOnce({ headers: { 'content-type': 'text/calendar' }, data: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n' })
    .mockResolvedValueOnce({ headers: { 'content-type': 'text/html' }, data: '<html>Sign in</html>' })
    .mockResolvedValueOnce({ headers: { 'content-type': 'text/calendar' }, data: 'not an iCalendar file' })
  await expect(readPersonalCalendar(range)).resolves.toBeNull()
  await expect(readPersonalCalendar(range)).rejects.toThrow('в неожиданном формате')
  await expect(readPersonalCalendar(range)).rejects.toThrow('в неожиданном формате')
})

it('treats the server empty-period problem as an empty result and propagates other failures', async () => {
  const missingRoute = { isAxiosError: true, response: { status: 404, data: { code: 'NOT_FOUND' } } }
  http.get
    .mockRejectedValueOnce({ isAxiosError: true, response: { status: 404, data: { code: 'NO_PUBLISHED_EVENTS' } } })
    .mockRejectedValueOnce(missingRoute)

  await expect(readPersonalCalendar(range)).resolves.toBeNull()
  await expect(readPersonalCalendar(range)).rejects.toBe(missingRoute)
})

it('still rejects non-JSON responses for the schedule JSON endpoint', async () => {
  http.request.mockResolvedValue({ status: 200, headers: { 'content-type': 'text/calendar' }, data: 'BEGIN:VCALENDAR' })
  await expect(api('get', '/api/me/schedule', { query: range })).rejects.toThrow('в неожиданном формате')
})
