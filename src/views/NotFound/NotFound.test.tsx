import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import NotFound from './NotFound'

test('renders not found message', () => {
  render(<NotFound />, { wrapper: MemoryRouter })
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(
    screen.getByRole('heading', { level: 1, name: /Page Not Found/i })
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute(
    'href',
    '/'
  )
})
