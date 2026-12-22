import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { checkSessionLog, type SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import { Session } from '@deepseek-ai/dsh-session-store'

export function createTestSession(id: SessionId, events?: readonly SessionEvent[]): Session {
  const log = checkSessionLog(id, undefined, events, undefined, 'snapshot')
  const data = new ArraySessionData(log, {} as never)
  return Session.fromData(data, { mode: 'create' })
}
