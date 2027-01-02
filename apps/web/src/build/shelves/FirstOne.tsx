import type { ReactNode } from 'react'
import { EmptyState } from '../../components/index'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { MakeButton } from './BaySide'

const THINGS = {
  pilots: buildShelvesCopy('pilots'),
  mechs: buildShelvesCopy('mechs'),
  crawlers: buildShelvesCopy('crawlers'),
  patterns: buildShelvesCopy('patterns')
}

/**
 * A Builder tab with nothing in it: what it holds, and the way to the first. A Mech's way and a
 * pattern's are the shelf's own (`action`); a pattern is saved from a Mech, so its tab says so.
 */
export function FirstOne(
  props:
    | { part: 'pilots' | 'crawlers'; off: boolean }
    | { part: 'mechs' | 'patterns'; action: ReactNode }
) {
  const things = THINGS[props.part]
  return (
    <section id={`shelf-${props.part}`} aria-label={things}>
      <EmptyState
        headline={buildShelvesCopy('noneYet', { things })}
        body={props.part === 'patterns' ? buildShelvesCopy('patternsFirst') : undefined}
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
