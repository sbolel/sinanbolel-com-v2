import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'

import { useNavigate } from 'react-router'
import useAuthDispatch from '@/store/auth/useAuthDispatch'
import logoutUser from '@/actions/logoutUser'
import { Routes } from '@/router/constants'
import SignOut from './SignOut'

jest.mock('react-router', () => ({
  useNavigate: jest.fn(),
}))
jest.mock('@/store/auth/useAuthDispatch')
jest.mock('@/actions/logoutUser', () => jest.fn())

test('logs out and navigates to login page', async () => {
  const dispatch = jest.fn()
  const navigate = jest.fn()
  ;(useAuthDispatch as jest.Mock).mockReturnValue(dispatch)
  ;(useNavigate as jest.Mock).mockReturnValue(navigate)
  ;(logoutUser as jest.Mock).mockResolvedValue(undefined)

  render(<SignOut />)

  await waitFor(() => {
    expect(logoutUser).toHaveBeenCalledWith(dispatch)
    expect(navigate).toHaveBeenCalledWith(Routes.AUTH_LOGIN, { replace: true })
  })
})

test('announces the request and retries a failure once in Strict Mode', async () => {
  const first = Promise.withResolvers<void>()
  const retry = Promise.withResolvers<void>()
  const navigate = jest.fn()
  const user = userEvent.setup()
  jest.mocked(useNavigate).mockReturnValue(navigate)
  jest
    .mocked(logoutUser)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(retry.promise)
  render(
    <StrictMode>
      <SignOut />
    </StrictMode>
  )

  expect(screen.getByRole('status')).toHaveTextContent('Signing out…')
  expect(logoutUser).toHaveBeenCalledTimes(1)
  await act(async () => first.reject(new Error('Fixture failure')))
  expect(screen.getByRole('alert')).toHaveTextContent('Could not sign out.')
  await user.tab()
  const retryButton = screen.getByRole('button', { name: 'Try again' })
  expect(retryButton).toHaveFocus()
  await user.keyboard('{Enter}{Enter}')
  expect(logoutUser).toHaveBeenCalledTimes(2)
  expect(retryButton).toHaveFocus()
  await act(async () => retry.resolve())
  expect(navigate).toHaveBeenCalledWith(Routes.AUTH_LOGIN, { replace: true })
})
