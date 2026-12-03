/**
 * @module components/SimpleLoadingFallback
 */
import Container from '@mui/material/Container'

const Fallback: React.FC = (): React.JSX.Element => (
  <Container
    component="main"
    data-testid="simple-loading-fallback"
    sx={{ bgcolor: 'background.paper', color: 'text.primary', py: 3 }}
  >
    <p role="status">Loading page…</p>
  </Container>
)

export default Fallback
