import { MemoryRouter } from 'react-router'
import { render, screen } from '@testing-library/react'
import { RouteNames, Routes } from '@/router/constants'
import AppDrawerButtonList from '@/layouts/AppLayout/AppDrawerButtonList'

test('renders the list of AppDrawerButton components', () => {
  render(<AppDrawerButtonList />, {
    wrapper: (props) => <MemoryRouter initialEntries={['/app']} {...props} />,
  })

  const dashboardButton = screen.getByRole('link', {
    name: RouteNames.DASHBOARD,
  })
  expect(dashboardButton).toBeInTheDocument()
  expect(dashboardButton).toHaveAttribute('href', Routes.DASHBOARD)
  expect(dashboardButton).toHaveAttribute('aria-current', 'page')
})
