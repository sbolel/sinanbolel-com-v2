import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ChatLoadResult } from './chatStatus'

type ChatReadOutcome =
  { status: 'ready'; error: null } | { status: 'error'; error: string }

export type StartChatRead = (
  settle: (getOutcome: () => ChatReadOutcome) => void
) => void | (() => void)

export default function useChatRead(
  start: StartChatRead | null
): ChatLoadResult {
  const [attempt, setAttempt] = useState(0)
  const request = useMemo(() => ({ start, attempt }), [start, attempt])
  const [settled, setSettled] = useState<{
    request: typeof request
    outcome: ChatReadOutcome
  } | null>(null)
  const committed = useRef<{ request: typeof request } | null>(null)

  const retry = useCallback(() => {
    committed.current = null
    setAttempt((value) => value + 1)
  }, [])

  useLayoutEffect(() => {
    // Invalidate callbacks before passive cleanup, including during Strict Mode replay.
    committed.current = { request }
    return () => {
      committed.current = null
    }
  }, [request])

  useEffect(() => {
    const lifetime = committed.current
    if (!request.start || lifetime?.request !== request) return
    return request.start((getOutcome) => {
      if (committed.current !== lifetime) return
      setSettled({ request, outcome: getOutcome() })
    })
  }, [request])

  const outcome = settled?.request === request ? settled.outcome : null
  return {
    status: start ? (outcome?.status ?? 'loading') : 'idle',
    error: outcome?.error ?? null,
    retry,
  }
}
