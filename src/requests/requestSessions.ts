const prefix = (accountId: number) => `slotwise-request-session:${accountId}:`

export function readRequestSessions(accountId: number) {
  const sessions = new Map<number, string>()
  try {
    const accountPrefix = prefix(accountId)
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith(accountPrefix)) continue
      const id = Number(key.slice(accountPrefix.length))
      if (Number.isSafeInteger(id) && id > 0) sessions.set(id, localStorage.getItem(key) ?? '')
    }
  } catch {
    // History links still work when the browser blocks storage.
  }
  return sessions
}

export function saveRequestSession(accountId: number, sessionId: number, name: string) {
  try {
    localStorage.setItem(prefix(accountId) + sessionId, name)
  } catch {
    // A storage failure must not turn a successful submission into an error.
  }
}
