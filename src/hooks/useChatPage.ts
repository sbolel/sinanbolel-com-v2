import { useMemo, useState, useRef } from 'react'
import {
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  startAfter,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import useChatRead, { type StartChatRead } from './useChatRead'
import { firebaseErrorCode, logFirebaseError } from '@/firebase/errors'

type Row = QueryDocumentSnapshot<DocumentData>
type PageKey = { source: Query; size: number }
type Page = {
  key: PageKey
  rows: Row[]
  hasMore: boolean
  maxRows: number
  pageStatus: 'idle' | 'loading' | 'error'
}

function mergeLiveRows(page: Page, live: Row[]): Page {
  const size = page.key.size
  const liveTail = live.at(-1)?.id
  const previousTailIndex = page.rows.findIndex(({ id }) => id === liveTail)

  if (page.maxRows === size || live.length < size || previousTailIndex < 0) {
    // When the live window jumps past every loaded row, start paging from
    // its new boundary so older loaded rows can't hide an unseen interval.
    return { ...page, rows: live, maxRows: size, hasMore: live.length === size }
  }

  const rows = [...live, ...page.rows.slice(previousTailIndex + 1)]
  return {
    ...page,
    rows: rows.slice(0, page.maxRows),
    hasMore: page.hasMore || rows.length > page.maxRows,
  }
}

export default function useChatPage(source: Query, size: number) {
  const key = useMemo(() => ({ source, size }), [source, size])
  const emptyPage = useMemo<Page>(
    () => ({
      key,
      rows: [],
      maxRows: size,
      hasMore: false,
      pageStatus: 'idle',
    }),
    [key, size]
  )
  const [page, setPage] = useState(emptyPage)
  const paging = useRef<PageKey | null>(null)

  const start = useMemo<StartChatRead>(
    () => (settle) =>
      onSnapshot(
        query(source, limit(size)),
        { includeMetadataChanges: true },
        (snapshot) => {
          settle(() => {
            if (
              snapshot.metadata.fromCache ||
              snapshot.metadata.hasPendingWrites
            ) {
              return { status: 'error', error: 'chat/server-unavailable' }
            }
            setPage((previous) =>
              mergeLiveRows(
                previous.key === key ? previous : emptyPage,
                snapshot.docs
              )
            )
            return { status: 'ready', error: null }
          })
        },
        (error) =>
          settle(() => {
            logFirebaseError('load-chat-page', error)
            return { status: 'error', error: firebaseErrorCode(error) }
          })
      ),
    [key, emptyPage, source, size]
  )

  const liveResult = useChatRead(start)
  const { rows, hasMore, pageStatus } = page.key === key ? page : emptyPage

  const loadMore = async () => {
    const cursor = rows.at(-1)
    if (!cursor || !hasMore || paging.current === key) return
    paging.current = key
    setPage((previous) =>
      previous.key === key
        ? {
            ...previous,
            // Keep the cursor usable if the live page advances during the fetch.
            maxRows: Math.max(previous.maxRows, previous.rows.length + size),
            pageStatus: 'loading',
          }
        : previous
    )
    try {
      const older = await getDocsFromServer(
        query(source, startAfter(cursor), limit(size))
      )
      setPage((previous) => {
        if (previous.key !== key) return previous
        if (!previous.hasMore || previous.rows.at(-1)?.id !== cursor.id) {
          return { ...previous, pageStatus: 'idle' }
        }

        const rows = [...previous.rows, ...older.docs]
        return {
          ...previous,
          rows,
          // Allow one page of new arrivals beyond explicitly loaded history.
          maxRows: rows.length + size,
          hasMore: older.size === size,
          pageStatus: 'idle',
        }
      })
    } catch (error) {
      logFirebaseError('load-older-chat-page', error)
      setPage((previous) =>
        previous.key === key ? { ...previous, pageStatus: 'error' } : previous
      )
    } finally {
      if (paging.current === key) paging.current = null
    }
  }

  return { ...liveResult, rows, hasMore, loadMore, pageStatus }
}
