import { render, screen } from '@testing-library/react'
import Fallback from '@/components/SimpleLoadingFallback'

test('renders', () => {
  render(<Fallback />)
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Loading page…')
})
