import { BrowserRouter, useRouteLoaderData } from 'react-router'
import { render, screen } from '@testing-library/react'
import Dashboard from './Dashboard'

jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  useRouteLoaderData: jest.fn(),
}))

beforeEach(() => {
  ;(useRouteLoaderData as jest.Mock).mockReturnValue({ username: 'alice' })
})

test('renders the username returned from the loader', async () => {
  render(<Dashboard />, { wrapper: BrowserRouter })
  expect(
    screen.getByRole('heading', { level: 1, name: /Welcome User/i })
  ).toHaveTextContent('Welcome User alice')
})
