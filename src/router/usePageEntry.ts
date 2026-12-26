import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export const PageEntryContext = createContext<
  ((heading: HTMLHeadingElement, page: string, isError: boolean) => void) | null
>(null)

export function usePageEntry(page: string, isError = false) {
  const reportEntry = useContext(PageEntryContext)
  const heading = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    if (heading.current) reportEntry?.(heading.current, page, isError)
  }, [reportEntry, page, isError])

  return heading
}
