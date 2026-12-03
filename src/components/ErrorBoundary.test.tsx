import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, useRouteError } from 'react-router'
import ErrorBoundary from '@/components/ErrorBoundary'

jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  useRouteError: jest.fn(),
}))

test('offers session recovery without a timed redirect', () => {
  jest.useFakeTimers()
  try {
    jest.mocked(useRouteError).mockReturnValue({
      status: 401,
      statusText: 'Unauthorized',
      data: '',
      internal: false,
    })

    render(<ErrorBoundary />, { wrapper: MemoryRouter })
    expect(
      screen.getByRole('heading', { level: 1 })
    ).toHaveAccessibleDescription(
      'Your session has expired. Please login again.'
    )
    act(() => jest.advanceTimersByTime(5000))
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      '/auth/logout'
    )
  } finally {
    jest.useRealTimers()
  }
})

test('provides a main landmark and recovery link for an unexpected error', () => {
  jest.mocked(useRouteError).mockReturnValue(new Error('Fixture failure'))
  render(<ErrorBoundary />, { wrapper: MemoryRouter })
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleDescription(
    'Something went wrong. Please try again.'
  )
  expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute(
    'href',
    '/'
  )
})
