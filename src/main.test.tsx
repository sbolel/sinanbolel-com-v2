import { createRoot } from 'react-dom/client'
import createAppRouter from '@/router/router'
import configureCognito from '@/utils/configureCognito'

jest.mock('react-dom/client', () => ({ createRoot: jest.fn() }))
jest.mock('react-router/dom', () => ({ RouterProvider: jest.fn() }))
jest.mock('@/router/router', () => jest.fn())
jest.mock('@/utils/configureCognito', () => jest.fn())
jest.mock('@/sass/style.scss', () => ({}), { virtual: true })

test('configures Cognito before router startup and handles a failed provider return', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  const render = jest.fn()
  const navigate = jest.fn()
  jest.mocked(createRoot).mockReturnValue({ render, unmount: jest.fn() })
  jest.mocked(createAppRouter).mockReturnValue({
    state: { location: { pathname: '/app' } },
    navigate,
  } as unknown as ReturnType<typeof createAppRouter>)
  jest.mocked(configureCognito).mockImplementation((callback) => {
    callback('failed')
    return undefined
  })

  await import('@/main')

  expect(
    jest.mocked(configureCognito).mock.invocationCallOrder[0]
  ).toBeLessThan(jest.mocked(createAppRouter).mock.invocationCallOrder[0])
  expect(createRoot).toHaveBeenCalledWith(document.getElementById('root'))
  expect(render).toHaveBeenCalledTimes(1)
  expect(navigate).toHaveBeenCalledWith('/auth/login', {
    replace: true,
    state: { federatedSignInFailed: true },
  })
})
