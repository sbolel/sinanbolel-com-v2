import { useRouteLoaderData } from 'react-router'
import Typography from '@mui/material/Typography'
import { RouteIds } from '@/router/constants'
import { usePageEntry } from '@/router/usePageEntry'
import type dashboardLoader from './Dashboard.loader'

export default function Dashboard() {
  const heading = usePageEntry('Dashboard')
  const data = useRouteLoaderData<typeof dashboardLoader>(RouteIds.PROTECTED)

  return (
    <Typography
      ref={heading}
      component="h1"
      tabIndex={-1}
      variant="body1"
      sx={{ overflowWrap: 'anywhere' }}
    >
      Welcome User <code>{data?.username}</code>
    </Typography>
  )
}
