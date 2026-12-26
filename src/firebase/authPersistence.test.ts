import type { Auth } from 'firebase/auth'
import { readCommittedChatUid } from './authPersistence'

const auth = {
  name: '[DEFAULT]',
  app: { options: { apiKey: 'synthetic-api-key' } },
} as Pick<Auth, 'app' | 'name'>

function mockBrowserStore() {
  const user = {
    result: {
      value: {
        uid: 'stored-user',
        stsTokenManager: { refreshToken: 'synthetic-credential' },
      },
    },
  }
  const records = {
    get: jest.fn(() => user),
    add: jest.fn(),
    delete: jest.fn(),
  }
  const transaction = {
    objectStore: jest.fn(() => records),
    oncomplete: () => {},
    onabort: () => {},
    error: new DOMException('Transaction did not commit', 'AbortError'),
  }
  const database = {
    transaction: jest.fn(() => transaction),
    close: jest.fn(),
  }
  const request = { result: database, onsuccess: () => {} }
  const open = jest.fn(() => request)
  Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    value: { open },
  })
  return { open, request, database, transaction, records }
}

afterEach(() => {
  Reflect.deleteProperty(window, 'indexedDB')
})

test('reads the exact Firebase Auth credential using a separate completed readonly transaction', async () => {
  const store = mockBrowserStore()
  const delivered = jest.fn()
  const pending = readCommittedChatUid(auth)
  void pending.then(delivered)
  expect(store.open).toHaveBeenCalledWith('firebaseLocalStorageDb')
  store.request.onsuccess()
  expect(store.database.transaction).toHaveBeenCalledWith(
    'firebaseLocalStorage',
    'readonly'
  )
  expect(store.records.get).toHaveBeenCalledWith(
    'firebase:authUser:synthetic-api-key:[DEFAULT]'
  )
  await Promise.resolve()
  expect(delivered).not.toHaveBeenCalled()
  store.transaction.oncomplete()
  await expect(pending).resolves.toBe('stored-user')
  expect(store.database.close).toHaveBeenCalledTimes(1)
})

test('rejects after a transaction abort even if the request already has a result', async () => {
  const store = mockBrowserStore()
  const pending = readCommittedChatUid(auth)
  store.request.onsuccess()
  store.transaction.onabort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})

test('preflights a committed write using a temporary key and leaves the credential untouched', async () => {
  const store = mockBrowserStore()
  const pending = readCommittedChatUid(auth, true)
  store.request.onsuccess()
  expect(store.database.transaction).toHaveBeenCalledWith(
    'firebaseLocalStorage',
    'readwrite'
  )
  expect(store.records.add).toHaveBeenCalledWith({
    fbase_key: 'sinan-chat-signup-write-probe',
    value: true,
  })
  expect(store.records.delete).toHaveBeenCalledWith(
    'sinan-chat-signup-write-probe'
  )
  store.transaction.oncomplete()
  await expect(pending).resolves.toBe('stored-user')
})
