import { useCallback, useRef } from 'react'
import { PageEntryContext } from '@/router/usePageEntry'
import { Outlet, useLocation, useNavigation } from 'react-router'
import Box from '@mui/material/Box'
import { visuallyHidden } from '@mui/utils'

export default function RouteAccessibility() {
  const { pathname } = useLocation()
  const navigation = useNavigation()
  const homeTitle = useRef(document.title || 'Sinan Bolel')
  const lastEntry = useRef({ pathname, isError: false })

  const reportEntry = useCallback(
    (heading: HTMLHeadingElement, page: string, isError: boolean) => {
      document.title = page ? `${page} | Sinan Bolel` : homeTitle.current
      const previous = lastEntry.current
      lastEntry.current = { pathname, isError }
      if (previous.pathname !== pathname || previous.isError !== isError) {
        heading.focus()
      }
    },
    [pathname]
  )

  return (
    <PageEntryContext.Provider value={reportEntry}>
      <Box component="div" role="status" sx={visuallyHidden}>
        {navigation.state === 'idle' ? '' : 'Loading page…'}
      </Box>
      <Outlet />
    </PageEntryContext.Provider>
  )
}
