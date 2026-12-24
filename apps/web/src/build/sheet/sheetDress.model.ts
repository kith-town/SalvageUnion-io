import type { CSSProperties } from 'react'
import { USER_MADE_HATCH } from '../../components/index'
import { foregroundOn } from '../../design/contrast'

/** As tall as its content; `#root`'s column keeps the foot on the window's edge. */
const ROOT = { background: 'var(--color-wk-bg)' } satisfies CSSProperties

/** A sheet's own look: its colour where it is not its kind's, and the hatch of a player-made thing. */
export function sheetDress(paint: string | undefined, userMade: boolean): CSSProperties {
  return {
    ...ROOT,
    ...(paint
      ? {
          '--sheet-tone': paint,
          '--on-tone-band':
            foregroundOn(paint, 'ink') === 'paper' ? 'var(--color-paper)' : 'var(--color-tone-ink)'
        }
      : {}),
    ...(userMade ? { '--su-split-hatch': USER_MADE_HATCH } : {})
  } as CSSProperties
}

/** A crawler's name that closes on a nickname in quotes, in two: Crawler #430 'Tenacity'. */
export function nicknamed(name: string): { name: string; nickname: string } | null {
  const [, first, ...quoted] = /^(\S.*?)\s+(?:'(.+)'|"(.+)"|“(.+)”|‘(.+)’)$/.exec(name) ?? []
  const nickname = quoted.find(Boolean)
  return first && nickname ? { name: first, nickname } : null
}
