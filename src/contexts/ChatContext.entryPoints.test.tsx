import { StrictMode } from 'react'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import {
  getAdditionalUserInfo,
  signInAnonymously,
  type User,
  type UserCredential,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import Root from '@/Root'
import Home from '@/views/Home/Home'
import AppLayout from '@/layouts/AppLayout/AppLayout'
import { auth, db } from '@/firebase'
import { findOrCreateConversation } from '@/firebase/chatConversation'

jest.mock('@/views/Home/Home.module.scss', () => ({}), { virtual: true })
jest.mock('@/hooks/useAutoScroll')
jest.mock('@/firebase/chatConversation', () => ({
  ...jest.requireActual('@/firebase/chatConversation'),
  findOrCreateConversation: jest.fn(),
}))

jest.mock('firebase/auth', () => ({
  getAdditionalUserInfo: jest.fn(),
  signInAnonymously: jest.fn(),
}))

jest.mock('firebase/firestore', () => ({
  addDoc: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(),
  getDocs: jest.fn(),
  limit: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  serverTimestamp: jest.fn(),
  setDoc: jest.fn(),
  where: jest.fn(),
}))

const newVisitor = { uid: 'new-visitor', isAnonymous: true } as User
const returningVisitor = { uid: 'returning-visitor', isAnonymous: true } as User
const sessionRef = { path: 'sessions/new-visitor' } as ReturnType<typeof doc>
const mockCollection = collection as jest.Mock
const mockSnapshot = onSnapshot as jest.Mock
const dashboardData = { jwtToken: 'dashboard-access-token' }
const observers = new Set<(user: User | null) => void>()
let restoration: ReturnType<typeof Promise.withResolvers<void>>

function observeUser(user: User | null) {
  Object.assign(auth, { currentUser: user })
  observers.forEach((notify) => notify(user))
}

async function restoreAuth(user: User | null = null) {
  await act(async () => {
    Object.assign(auth, { currentUser: user })
    restoration.resolve()
  })
}

function renderEntryPoint(path: '/' | '/dashboard') {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Root />,
        children: [
          { index: true, element: <Home /> },
          {
            id: 'dashboard',
            path: 'dashboard',
            element: <AppLayout />,
            loader: () => dashboardData,
          },
        ],
      },
    ],
    {
      initialEntries: [path],
      hydrationData: { loaderData: { dashboard: dashboardData } },
    }
  )
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  )
}

async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element)
  })
}

async function openChat() {
  await click(screen.getByRole('button', { name: 'open chat' }))
  return within(screen.getByRole('dialog', { name: 'Chat with Sinan' }))
}

beforeEach(() => {
  observers.clear()
  restoration = Promise.withResolvers<void>()
  Object.assign(auth, { currentUser: null })
  jest.mocked(auth.authStateReady).mockReturnValue(restoration.promise)
  jest.mocked(auth.onAuthStateChanged).mockImplementation((notify, onError) => {
    if (typeof notify !== 'function')
      throw new Error('Expected a user callback')
    observers.add(notify)
    void restoration.promise.then(
      () => {
        if (observers.has(notify)) notify(auth.currentUser)
      },
      (error) => {
        if (observers.has(notify)) onError?.(error)
      }
    )
    return () => {
      observers.delete(notify)
    }
  })
  jest.mocked(signInAnonymously).mockImplementation(async () => {
    observeUser(newVisitor)
    return { user: newVisitor } as UserCredential
  })
  jest.mocked(getAdditionalUserInfo).mockReturnValue({
    isNewUser: true,
    profile: null,
    providerId: null,
  })
  jest.mocked(doc).mockReturnValue(sessionRef)
  mockCollection.mockImplementation((_db, ...segments: string[]) => ({
    path: segments.join('/'),
  }))
  jest
    .mocked(serverTimestamp)
    .mockReturnValue(
      'server-time' as unknown as ReturnType<typeof serverTimestamp>
    )
  jest.mocked(getDocs).mockResolvedValue({
    docs: [],
    empty: true,
    metadata: { fromCache: false },
  } as unknown as Awaited<ReturnType<typeof getDocs>>)
  jest
    .mocked(addDoc)
    .mockResolvedValue({ id: 'new-chat' } as Awaited<ReturnType<typeof addDoc>>)
  jest.mocked(findOrCreateConversation).mockResolvedValue('new-chat')
})

test.each(['/', '/dashboard'] as const)(
  '%s leaves Firebase and Firestore untouched when consent is declined or dismissed',
  async (path) => {
    renderEntryPoint(path)
    await restoreAuth()

    expect(signInAnonymously).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
    const dialog = await openChat()
    expect(dialog.getByRole('button', { name: 'Start chat' })).toBeEnabled()
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument()
    await click(dialog.getByRole('button', { name: 'Not now' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'open chat' })).toHaveFocus()
    )

    const reopened = await openChat()
    await act(async () => {
      fireEvent.keyDown(reopened.getByRole('button', { name: 'Start chat' }), {
        key: 'Escape',
      })
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    await openChat()
    const outside = screen.getByRole('dialog').parentElement!
    await act(async () => {
      fireEvent.mouseDown(outside)
      fireEvent.click(outside)
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    const afterDismissal = await openChat()
    expect(
      afterDismissal.getByRole('button', { name: 'Start chat' })
    ).toBeEnabled()
    expect(signInAnonymously).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
    expect(getDocs).not.toHaveBeenCalled()
    expect(onSnapshot).not.toHaveBeenCalled()
    expect(addDoc).not.toHaveBeenCalled()
    expect(findOrCreateConversation).not.toHaveBeenCalled()
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s shares one signup and session across repeated consent clicks and opens',
  async (path) => {
    const signup = Promise.withResolvers<void>()
    jest.mocked(signInAnonymously).mockImplementation(async () => {
      await signup.promise
      observeUser(newVisitor)
      return { user: newVisitor } as UserCredential
    })
    renderEntryPoint(path)
    await restoreAuth()

    const dialog = await openChat()
    const start = dialog.getByRole('button', { name: 'Start chat' })
    await act(async () => {
      start.click()
      start.click()
    })
    await waitFor(() => expect(signInAnonymously).toHaveBeenCalledTimes(1))
    expect(setDoc).not.toHaveBeenCalled()
    await click(dialog.getByRole('button', { name: 'close chat dialog' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    const reopened = await openChat()
    expect(reopened.getByRole('status')).toHaveTextContent('Connecting to chat')
    await act(async () => signup.resolve())
    const input = reopened.getByRole('textbox', { name: 'Message input' })
    expect(input).toHaveFocus()
    expect(doc).toHaveBeenCalledWith(db, 'sessions', 'new-visitor')
    expect(setDoc).toHaveBeenCalledTimes(1)
    expect(setDoc).toHaveBeenCalledWith(
      sessionRef,
      { createdAt: 'server-time', lastActive: 'server-time' },
      { merge: true }
    )
    expect(addDoc).not.toHaveBeenCalled()
    expect(findOrCreateConversation).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Hello from the new visitor' } })
    await click(reopened.getByRole('button', { name: 'send message' }))
    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1))
    expect(findOrCreateConversation).toHaveBeenCalledTimes(1)
    expect(addDoc).toHaveBeenCalledWith(
      { path: 'chats/new-chat/messages' },
      {
        from: 'new-visitor',
        body: 'Hello from the new visitor',
        createdAt: 'server-time',
      }
    )
    expect(signInAnonymously).toHaveBeenCalledTimes(1)
    expect(setDoc).toHaveBeenCalledTimes(1)
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s restores the saved UID and sends in the existing conversation',
  async (path) => {
    jest.mocked(getDocs).mockResolvedValue({
      docs: [
        { id: 'saved-chat', data: () => ({ userId: 'returning-visitor' }) },
      ],
    } as unknown as Awaited<ReturnType<typeof getDocs>>)
    mockSnapshot.mockImplementation(
      (_query: unknown, next: (snapshot: unknown) => void) => {
        next({
          docs: [
            {
              data: () => ({
                body: 'A saved message',
                from: 'returning-visitor',
              }),
            },
          ],
        })
        return jest.fn()
      }
    )
    renderEntryPoint(path)
    const dialog = await openChat()
    expect(dialog.queryByRole('button', { name: 'Start chat' })).toBeNull()
    expect(signInAnonymously).not.toHaveBeenCalled()

    await restoreAuth(returningVisitor)
    expect(await dialog.findByText('A saved message')).toBeVisible()
    expect(where).toHaveBeenCalledWith('userId', '==', 'returning-visitor')
    expect(dialog.queryByRole('button', { name: 'Start chat' })).toBeNull()
    fireEvent.change(dialog.getByRole('textbox', { name: 'Message input' }), {
      target: { value: 'A reply to the saved conversation' },
    })
    await click(dialog.getByRole('button', { name: 'send message' }))
    await waitFor(() => expect(addDoc).toHaveBeenCalledTimes(1))
    expect(addDoc).toHaveBeenCalledWith(
      { path: 'chats/saved-chat/messages' },
      {
        from: 'returning-visitor',
        body: 'A reply to the saved conversation',
        createdAt: 'server-time',
      }
    )
    expect(signInAnonymously).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
    expect(findOrCreateConversation).not.toHaveBeenCalled()
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s keeps signup retry explicit',
  async (path) => {
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      jest.mocked(signInAnonymously).mockRejectedValueOnce({
        code: 'auth/network-request-failed',
      })
      renderEntryPoint(path)
      await restoreAuth()
      const dialog = await openChat()
      await click(dialog.getByRole('button', { name: 'Start chat' }))
      expect(await dialog.findByRole('button', { name: 'Retry' })).toBeVisible()
      expect(setDoc).not.toHaveBeenCalled()
      expect(getDocs).not.toHaveBeenCalled()
      await click(dialog.getByRole('button', { name: 'close chat dialog' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )

      const reopened = await openChat()
      const retry = reopened.getByRole('button', { name: 'Retry' })
      expect(signInAnonymously).toHaveBeenCalledTimes(1)
      await click(retry)
      expect(
        await reopened.findByRole('textbox', { name: 'Message input' })
      ).toBeEnabled()
      expect(signInAnonymously).toHaveBeenCalledTimes(2)
      expect(setDoc).toHaveBeenCalledTimes(1)
    } finally {
      logError.mockRestore()
    }
  }
)

function enterMessage(dialog: ReturnType<typeof within>, body: string) {
  fireEvent.change(dialog.getByRole('textbox', { name: 'Message input' }), {
    target: { value: body },
  })
  return dialog.getByRole('button', { name: 'send message' })
}

describe.each(['/', '/dashboard'] as const)(
  '%s signup capabilities',
  (path) => {
    test.each([
      ['missing', undefined],
      [
        'denied',
        {
          request: () =>
            Promise.reject(new DOMException('Lock denied', 'SecurityError')),
        },
      ],
    ] as const)(
      'explains how to enable %s tab coordination without offering signup retry',
      async (_availability, unavailableLocks) => {
        const locks = Object.getOwnPropertyDescriptor(navigator, 'locks')!
        Object.defineProperty(navigator, 'locks', {
          ...locks,
          value: unavailableLocks,
        })
        const log = jest.spyOn(console, 'error').mockImplementation(() => {})
        try {
          renderEntryPoint(path)
          await restoreAuth()
          const dialog = await openChat()
          await click(dialog.getByRole('button', { name: 'Start chat' }))
          expect(dialog.getByRole('alert')).toHaveTextContent(
            /open this site over HTTPS in an up-to-date browser/i
          )
          expect(dialog.queryByRole('button', { name: 'Retry' })).toBeNull()
          expect(signInAnonymously).not.toHaveBeenCalled()
          expect(setDoc).not.toHaveBeenCalled()
        } finally {
          Object.defineProperty(navigator, 'locks', locks)
          log.mockRestore()
        }
      }
    )

    test.each(['getItem', 'setItem'] as const)(
      'offers a reload after access to shared storage through %s is denied',
      async (method) => {
        const storage = jest
          .spyOn(Storage.prototype, method)
          .mockImplementation(() => {
            throw new DOMException(
              'Browser blocked site storage',
              'SecurityError'
            )
          })
        const log = jest.spyOn(console, 'error').mockImplementation(() => {})
        try {
          renderEntryPoint(path)
          await restoreAuth()
          const dialog = await openChat()
          await click(dialog.getByRole('button', { name: 'Start chat' }))
          expect(dialog.getByRole('alert')).toHaveTextContent(
            /allow site storage for this site, then reload/i
          )
          expect(
            dialog.getByRole('button', { name: 'Reload page' })
          ).toBeEnabled()
          expect(dialog.queryByRole('button', { name: 'Retry' })).toBeNull()
          expect(signInAnonymously).not.toHaveBeenCalled()
          expect(setDoc).not.toHaveBeenCalled()
        } finally {
          storage.mockRestore()
          log.mockRestore()
        }
      }
    )
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s offers page reload when Firebase cannot restore auth',
  async (path) => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderEntryPoint(path)
      await act(async () => restoration.reject(new Error('Restore failed')))
      const dialog = await openChat()
      expect(dialog.getByRole('button', { name: 'Reload page' })).toBeVisible()
      expect(dialog.queryByRole('button', { name: 'Retry' })).toBeNull()
      expect(dialog.queryByRole('button', { name: 'Start chat' })).toBeNull()
      expect(signInAnonymously).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s discards the previous UID draft and preserves a new draft after failed delivery',
  async (path) => {
    const firstWrite =
      Promise.withResolvers<Awaited<ReturnType<typeof addDoc>>>()
    const conversation = { id: 'new-chat' } as Awaited<
      ReturnType<typeof addDoc>
    >
    jest
      .mocked(addDoc)
      .mockReturnValueOnce(firstWrite.promise)
      .mockRejectedValueOnce({ code: 'unavailable' })
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderEntryPoint(path)
      await restoreAuth(returningVisitor)
      const dialog = await openChat()
      await click(enterMessage(dialog, 'Private to UID A'))
      expect(addDoc).toHaveBeenCalledTimes(1)
      act(() => observeUser(null))
      await click(dialog.getByRole('button', { name: 'Start chat' }))
      expect(dialog.getByRole('textbox')).toHaveValue('')
      await click(enterMessage(dialog, 'Draft from UID B'))
      expect(
        dialog.getByText('Failed to send message. Please try again.')
      ).toBeVisible()
      await act(async () => firstWrite.resolve(conversation))
      expect(dialog.getByRole('textbox')).toHaveValue('Draft from UID B')
      expect(addDoc).toHaveBeenLastCalledWith(
        { path: 'chats/new-chat/messages' },
        {
          from: 'new-visitor',
          body: 'Draft from UID B',
          createdAt: 'server-time',
        }
      )
    } finally {
      log.mockRestore()
    }
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s waits for authoritative empty history before creating a conversation',
  async (path) => {
    jest
      .mocked(getDocs)
      .mockResolvedValueOnce({
        docs: [],
        empty: true,
        metadata: { fromCache: true },
      } as unknown as Awaited<ReturnType<typeof getDocs>>)
      .mockResolvedValue({
        docs: [{ id: 'old-chat', data: () => ({}) }],
        metadata: { fromCache: false },
      } as unknown as Awaited<ReturnType<typeof getDocs>>)
    mockSnapshot.mockImplementation((_query, next) => {
      next({ docs: [] })
      return () => {}
    })
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderEntryPoint(path)
      await restoreAuth(returningVisitor)
      const dialog = await openChat()
      expect(enterMessage(dialog, 'Keep this draft')).toBeDisabled()
      expect(addDoc).not.toHaveBeenCalled()
      expect(findOrCreateConversation).not.toHaveBeenCalled()
      await click(dialog.getByRole('button', { name: 'Retry' }))
      expect(dialog.getByRole('textbox')).toHaveValue('Keep this draft')
      await click(dialog.getByRole('button', { name: 'send message' }))
      expect(addDoc).toHaveBeenCalledTimes(1)
      expect(findOrCreateConversation).not.toHaveBeenCalled()
      expect(addDoc).toHaveBeenCalledWith(
        { path: 'chats/old-chat/messages' },
        {
          from: 'returning-visitor',
          body: 'Keep this draft',
          createdAt: 'server-time',
        }
      )
    } finally {
      log.mockRestore()
    }
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s reuses pending conversation creation after the composer remounts',
  async (path) => {
    const creation = Promise.withResolvers<string>()
    jest.mocked(findOrCreateConversation).mockReturnValueOnce(creation.promise)
    renderEntryPoint(path)
    await restoreAuth(returningVisitor)
    const dialog = await openChat()
    await click(enterMessage(dialog, 'Sent before closing'))
    await click(dialog.getByRole('button', { name: 'close chat dialog' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
    )
    const reopened = await openChat()
    await click(enterMessage(reopened, 'Sent after opening'))
    expect(addDoc).not.toHaveBeenCalled()
    expect(findOrCreateConversation).toHaveBeenCalledTimes(1)
    await act(async () => creation.resolve('one-chat'))
    expect(addDoc).toHaveBeenCalledTimes(2)
    for (const body of ['Sent before closing', 'Sent after opening']) {
      expect(addDoc).toHaveBeenCalledWith(
        { path: 'chats/one-chat/messages' },
        {
          from: 'returning-visitor',
          body,
          createdAt: 'server-time',
        }
      )
    }
  }
)

test.each(['/', '/dashboard'] as const)(
  '%s keeps launcher focus when signup finishes during dialog exit',
  async (path) => {
    const signup = Promise.withResolvers<UserCredential>()
    jest.mocked(signInAnonymously).mockReturnValueOnce(signup.promise)
    renderEntryPoint(path)
    await restoreAuth()
    const launcher = screen.getByRole('button', { name: 'open chat' })
    const dialog = await openChat()
    await click(dialog.getByRole('button', { name: 'Start chat' }))
    await click(dialog.getByRole('button', { name: 'close chat dialog' }))
    expect(screen.getByRole('dialog', { hidden: true })).toBeInTheDocument()
    await act(async () => {
      observeUser(newVisitor)
      signup.resolve({ user: newVisitor } as UserCredential)
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
    )
    expect(launcher).toHaveFocus()
  }
)
