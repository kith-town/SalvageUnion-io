import { useRouter } from '@tanstack/react-router'
import { useCallback, useRef, useState, useSyncExternalStore } from 'react'

/**
 * Which part of a page its address names (`/build/#shelf-mechs`): one of
 * `parts`, else the first. The router's own address where there is one, so a
 * press on a tab, the header's links and Back all move it alike.
 *
 * The address moves before the page does: while the next page loads this one is
 * still drawn, and it keeps the part it had open.
 */
export function useHashPart<const T extends string>(parts: readonly [T, ...T[]]): T {
  // No router in a component test, nor where the build draws the page.
  const router = useRouter({ warn: false })
  const listen = useCallback(
    (changed: () => void) => {
      const off = router?.history.subscribe(changed)
      window.addEventListener('hashchange', changed)
      window.addEventListener('popstate', changed)
      return () => {
        off?.()
        window.removeEventListener('hashchange', changed)
        window.removeEventListener('popstate', changed)
      }
    },
    [router]
  )
  const address = () => (router ? router.history.location : window.location)
  const [home] = useState(() => address().pathname.replace(/\/$/, ''))
  const open = useRef(parts[0])
  return useSyncExternalStore(
    listen,
    () => {
      const { pathname, hash } = address()
      if (pathname.replace(/\/$/, '') === home)
        // Another anchor (the skip link's) leaves the open part be.
        open.current =
          parts.find(part => `#${part}` === hash) ?? (/^#?$/.test(hash) ? parts[0] : open.current)
      return open.current
    },
    () => parts[0]
  )
}
