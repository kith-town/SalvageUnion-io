import type { ReactNode } from 'react'
import { EmptyState } from '../../components/index'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { MakeButton } from './BaySide'

const WORDS = {
  pilots: { things: buildShelvesCopy('pilots'), how: buildShelvesCopy('pilotsFirst') },
  mechs: { things: buildShelvesCopy('mechs'), how: buildShelvesCopy('mechsFirst') },
  crawlers: { things: buildShelvesCopy('crawlers'), how: buildShelvesCopy('crawlersFirst') },
  patterns: { things: buildShelvesCopy('patterns'), how: buildShelvesCopy('patternsFirst') }
}

/**
 * A Builder tab with nothing in it: what it holds, how one is made, and the way
 * to the first. A Mech's way and a pattern's are the shelf's own (`action`).
 */
export function FirstOne(
  props:
    | { part: 'pilots' | 'crawlers'; off: boolean }
    | { part: 'mechs' | 'patterns'; action: ReactNode }
) {
  const { things, how } = WORDS[props.part]
  return (
    <section id={`shelf-${props.part}`} aria-label={things}>
      <EmptyState
        headline={buildShelvesCopy('noneYet', { things })}
        body={how}
        action={
          'action' in props ? (
            props.action
          ) : (
            <MakeButton href={`/${props.part}/new`} off={props.off} variant="primary">
              {props.part === 'pilots'
                ? buildShelvesCopy('firstPilot')
                : buildShelvesCopy('firstCrawler')}
            </MakeButton>
          )
        }
      />
    </section>
  )
}
