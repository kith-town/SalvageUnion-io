/**
 * Who a unit is, on its Live Sheet: what it is built as, its pattern and its
 * Game, then its marks (where it came from, its rank, out of play). A split
 * sheet says it at the head of the side half, beside the art (`SheetWho`);
 * paper stamps it on the band (`SheetBandStamps`).
 */

import type { ReactNode } from 'react'
import { Facts } from '../../components/app'
import {
  Chips,
  HomebrewStamp,
  InlineRef,
  Mention,
  relation,
  Stat,
  Tag
} from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { BandStamp, PatternStamp } from './bandStamps.model'
import { patternName } from './bandStamps.model'
import type { SheetBand } from './sheetViewProps.model'

/** A unit that is out of play: its stamp ("Killed in Action") and what that means. */
export type SheetUnitOut = { stamp: string; note: string }

/** Whose companion it is. */
export type SheetHost = { name: string; href?: string | undefined }

type SheetAbout = {
  host?: SheetHost | undefined
  /** A player's own making, and whose. */
  userMade?: { madeBy: string } | undefined
  stamp?: BandStamp | undefined
  fromPattern?: PatternStamp | undefined
  game?: SheetBand['game']
  source?: 'starter' | 'homebrew' | undefined
  out?: SheetUnitOut | undefined
  /** The unit's rank chip, and Edit's act on what it is built as. */
  rank?: ReactNode
  kindAction?: ReactNode
  /** Those two stand on the area rail instead. */
  inRail: boolean
}

/** Only the host's stamps: the unit's own chips are its body's. */
const NO_CHIPS = { durations: [], facts: [], tags: [] }

export function SheetWho({
  stamp,
  fromPattern,
  game,
  source,
  out,
  rank,
  kindAction,
  inRail,
  host,
  userMade
}: SheetAbout) {
  return (
    <>
      <Facts
        className="su-split-who"
        itemClassName="su-split-who__fact"
        facts={[
          host && {
            key: 'host',
            label: buildSheetCopy('companionOf'),
            value: host.href ? <InlineRef href={host.href}>{host.name}</InlineRef> : host.name
          },
          stamp && {
            key: 'stamp',
            label: stamp.label,
            value: <Mention entityRef={stamp.entityRef}>{stamp.name}</Mention>
          },
          fromPattern && {
            key: 'pattern',
            label: buildSheetCopy('pattern'),
            value: <PatternName pattern={fromPattern} />
          },
          game && {
            key: 'game',
            label: buildSheetCopy('game'),
            value: game.href ? <InlineRef href={game.href}>{game.name}</InlineRef> : game.name
          },
          userMade && {
            key: 'made-by',
            label: buildSheetCopy('madeBy'),
            value: userMade.madeBy
          }
        ]}
      />
      <Chips
        className="su-split-who__marks"
        size="compact"
        chips={NO_CHIPS}
        marks={
          <>
            {(userMade || source === 'homebrew') && <HomebrewStamp size="full" />}
            {source === 'starter' && <Stat label={buildSheetCopy('starterKit')} />}
          </>
        }
        nodes={{
          rank: inRail ? undefined : rank,
          relation: inRail ? undefined : kindAction
        }}
        state={out && <Stat label={out.stamp} state="critical" wrap />}
      />
    </>
  )
}

export function SheetBandStamps({
  stamp,
  fromPattern,
  game,
  source,
  out,
  rank,
  kindAction,
  inRail,
  host,
  userMade
}: SheetAbout) {
  return (
    // One `Chips` strip (C2), each stamp in its class's lane: the marks, the
    // rank, what it is built as and who made it (the relations), then the
    // unit-out state. Nothing to stamp, none.
    <Chips
      className="su-entity-stamps su-sheet-band-stamps"
      size="compact"
      chips={NO_CHIPS}
      marks={
        <>
          {(userMade || source === 'homebrew') && <HomebrewStamp size="full" />}
          {source === 'starter' && <Stat label={buildSheetCopy('starterKit')} />}
        </>
      }
      nodes={{
        rank: inRail ? undefined : rank,
        relation: (
          <>
            {host && (
              <Tag
                tag={relation('host', buildSheetCopy('companionOf'), host.name, {
                  href: host.href
                })}
                linkable
                wrap
              />
            )}
            {stamp &&
              (stamp.entityRef ? (
                <Tag
                  tag={relation('stamp', stamp.label, stamp.entityRef.name, {
                    ref: stamp.entityRef
                  })}
                  linkable
                  wrap
                />
              ) : (
                <Stat label={stamp.label} value={stamp.name} wrap />
              ))}
            {/* With no rail (a phone) it follows the stamp it changes to the
                          page's first row, and the name keeps the switch beside it. */}
            {!inRail && kindAction}
            {fromPattern &&
              (fromPattern.href || fromPattern.page ? (
                <Tag
                  tag={relation('pattern', buildSheetCopy('pattern'), patternName(fromPattern), {
                    href: fromPattern.href,
                    page: fromPattern.page
                  })}
                  linkable
                  wrap
                />
              ) : (
                <Stat label={buildSheetCopy('pattern')} value={patternName(fromPattern)} wrap />
              ))}
            {/* What differs is the body's first line, with what to do about it (r6 E2). */}
            {userMade && <Stat label={buildSheetCopy('madeBy')} value={userMade.madeBy} wrap />}
            {game && (
              <Tag tag={relation('game', buildSheetCopy('game'), game.name, game)} linkable wrap />
            )}
          </>
        )
      }}
      state={out && <Stat label={out.stamp} state="critical" wrap />}
    />
  )
}

/** A mech's pattern: a saved one's own page (an app route), a book one's Reference page (a document). */
function PatternName({ pattern }: { pattern: PatternStamp }) {
  const name = patternName(pattern)
  if (pattern.page) {
    return (
      <a href={pattern.page} className="su-inline-ref su-inline-ref--link">
        {name}
      </a>
    )
  }
  return pattern.href ? <InlineRef href={pattern.href}>{name}</InlineRef> : name
}
