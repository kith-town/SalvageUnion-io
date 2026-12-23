import { useLayoutEffect, useState } from 'react'
import { widthAtLeast } from '../../design/tokens'

const RAIL_QUERY = widthAtLeast('lg')

function findSlot(): HTMLElement | null {
  for (const slot of document.querySelectorAll<HTMLElement>('[data-rail-acts]')) {
    // Three rails are served, one shows: its slot has a box.
    if (slot.offsetParent !== null) return slot
  }
  return null
}

/** The shown rail's slot, or null where there is none. */
export function useRailSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null)

  // Before the paint: drawn in the band first, the acts pushed the page's name down a row.
  useLayoutEffect(() => {
    const media = window.matchMedia(RAIL_QUERY)
    let frame = 0
    let tries = 0
    const place = () => {
      const found = media.matches ? findSlot() : null
      setSlot(found)
      // The bar can mount after the page: look again for a moment.
      if (media.matches && !found && tries < 60) {
        tries += 1
        frame = requestAnimationFrame(place)
      }
    }
    place()
    media.addEventListener('change', place)
    // The bar shows the rail of its `data-mode`, and that can change under an
    // open page (a pilot found to be in a Game reads under Play): follow it,
    // or the acts stay in a rail that no longer shows.
    const area = new MutationObserver(() => {
      tries = 0
      place()
    })
    area.observe(document.body, { attributes: true, attributeFilter: ['data-mode'], subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      media.removeEventListener('change', place)
      area.disconnect()
    }
  }, [])

  return slot
}
