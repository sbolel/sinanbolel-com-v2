import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router'
import useAuthState from '@/store/auth/useAuthState'
import HeaderAuthButton from '@/components/HeaderAuthButton'

jest.mock('@/store/auth/useAuthDispatch')
jest.mock('@/store/auth/useAuthState')
jest.mock('@/store/auth/AuthDispatchContext')
jest.mock('@/store/auth/AuthStateContext')
jest.mock('@/store/auth/AuthProvider')
jest.mock('@/store/auth/AuthReducer')

afterEach(() => {
  jest.clearAllMocks()
})

test('renders empty container when jwtToken is null', () => {
  ;(useAuthState as jest.Mock).mockReturnValue({ jwtToken: null })
  render(<HeaderAuthButton />, { wrapper: BrowserRouter })
  const buttonContainer = screen.queryByRole('link')
  expect(buttonContainer).toBeNull()
})

test('renders login button when jwtToken is undefined', () => {
  ;(useAuthState as jest.Mock).mockReturnValue({ jwtToken: undefined })
  render(<HeaderAuthButton />, { wrapper: BrowserRouter })
  const loginButton = screen.getByRole('link', { name: /login/i })
  expect(loginButton).toHaveAttribute('href', '/auth/login')
})

test('renders logout button when jwtToken is defined', () => {
  ;(useAuthState as jest.Mock).mockReturnValue({ jwtToken: 'mockToken' })
  render(<HeaderAuthButton />, { wrapper: BrowserRouter })
  const logoutButton = screen.getByRole('link', { name: /logout/i })
  expect(logoutButton).toHaveAttribute('href', '/auth/logout')
})
