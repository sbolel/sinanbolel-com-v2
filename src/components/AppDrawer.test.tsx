import { render, screen } from '@testing-library/react'
import AppDrawer from '@/components/AppDrawer'

test('renders the AppDrawer in open state', () => {
  render(<AppDrawer open />)
  const drawerElement = screen.getByRole('navigation')
  expect(drawerElement).toBeInTheDocument()
  expect(drawerElement).toBeVisible()
})

test('renders the AppDrawer in closed state', () => {
  render(<AppDrawer open={false} />)
  const drawerElement = screen.getByRole('navigation')
  expect(drawerElement).toBeInTheDocument()
  expect(drawerElement).toBeVisible()
  expect(drawerElement).toHaveClass('MuiDrawer-docked')
})
