import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router'
import SvgIcon from '@mui/material/SvgIcon'
import AppDrawerButton from '@/components/AppDrawerButton'

const mockProps = {
  label: 'Test Button',
  to: '/test',
  icon: (
    <SvgIcon titleAccess="Test icon">
      <path d="M0 0h24v24H0z" fill="none" />
    </SvgIcon>
  ),
}

beforeEach(() => {
  render(
    <BrowserRouter>
      <AppDrawerButton {...mockProps} />
    </BrowserRouter>
  )
})

test('renders one named link', () => {
  expect(screen.getByRole('link', { name: 'Test Button' })).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('renders the icon', () => {
  const icon = screen.getByTitle(/test icon/i)
  expect(icon).toBeInTheDocument()
})

test('navigates to the given URL when the button is clicked', () => {
  const link = screen.getByRole('link', { name: /Test Button/i })
  expect(link).toHaveAttribute('href', '/test')
})
