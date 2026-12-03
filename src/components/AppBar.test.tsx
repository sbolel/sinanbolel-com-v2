import { render, screen } from '@testing-library/react'
import AppBar from '@/components/AppBar'

test('renders the AppBar with closed drawer', () => {
  render(<AppBar open={false} />)
  const appBarElement = screen.getByRole('banner')
  expect(appBarElement).toBeInTheDocument()
  expect(appBarElement).toHaveStyle(`width: 100%`)
})

test('preserves the full-width header before the desktop drawer breakpoint', () => {
  render(<AppBar open />)
  const appBarElement = screen.getByRole('banner')
  expect(appBarElement).toBeInTheDocument()
  expect(appBarElement).toHaveStyle('width: 100%')
})
