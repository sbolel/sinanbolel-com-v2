import { useEffect } from 'react'

const useAutoScroll = <T>(
  dependency: T,
  ref: React.RefObject<HTMLDivElement | null>
) => {
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [dependency, ref])
}

export default useAutoScroll
