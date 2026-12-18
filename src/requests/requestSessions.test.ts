import { afterEach, expect, it, vi } from 'vitest'
import { readRequestSessions, saveRequestSession } from './requestSessions'

afterEach(() => vi.unstubAllGlobals())

it('remembers sessions across page loads and isolates different accounts', () => {
  const entries = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    get length() { return entries.size },
    key: (index: number) => [...entries.keys()][index] ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    getItem: (key: string) => entries.get(key) ?? null,
  })

  saveRequestSession(1, 21, 'Защиты')
  saveRequestSession(1, 22, '')
  saveRequestSession(10, 23, 'Консультации')
  saveRequestSession(1, 22, 'Предзащиты')

  expect([...readRequestSessions(1)]).toEqual([[21, 'Защиты'], [22, 'Предзащиты']])
  expect([...readRequestSessions(10)]).toEqual([[23, 'Консультации']])
  expect([...readRequestSessions(2)]).toEqual([])
})

it('keeps the requests flow usable when browser storage is blocked', () => {
  vi.stubGlobal('localStorage', {
    get length() { throw new Error('Storage disabled') },
    setItem: () => { throw new Error('Storage disabled') },
  })
  expect(readRequestSessions(1).size).toBe(0)
  expect(() => saveRequestSession(1, 21, 'Защиты')).not.toThrow()
})
