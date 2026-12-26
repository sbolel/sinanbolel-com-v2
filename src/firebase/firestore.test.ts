import { sendMessage } from './firestore'
import { sendChatMessage } from './chatTransaction'
import { restoredChatUser } from './auth'

jest.mock('@/firebase', () => ({ db: {} }))
jest.mock('./auth', () => ({ restoredChatUser: jest.fn() }))
jest.mock('./chatTransaction', () => ({ sendChatMessage: jest.fn() }))

const message = { id: 'stable-id', from: 'owner', body: 'Hello' }

test('checks ownership inside each transaction attempt before sending', async () => {
  jest
    .mocked(sendChatMessage)
    .mockImplementation(async (_db, _message, assertUser) => {
      assertUser()
      return 'id'
    })
  jest
    .mocked(restoredChatUser)
    .mockReturnValue({ uid: 'owner' } as ReturnType<typeof restoredChatUser>)
  await expect(sendMessage(message)).resolves.toBe('id')
  jest
    .mocked(restoredChatUser)
    .mockReturnValue({ uid: 'different' } as ReturnType<
      typeof restoredChatUser
    >)
  await expect(sendMessage(message)).rejects.toMatchObject({
    code: 'chat/auth-changed',
  })
})
