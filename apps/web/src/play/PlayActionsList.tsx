/**
 * PlayActionsList — the Actions column outside Downtime (play.md §5, R65):
 * what is on hand as one masonry (`MiniGrid`), in the order it is carried and
 * never grouped by action type: each row says its type on its own chip. The
 * Reactor and Mount close the list under their Mini Slab; then the collapsed
 * actions every pilot has (Core Book p.248-249); then the collapsed Not on hand group, each line saying what it needs. Every line is a
 * contentful Mini (ruleset §1.3, ADR-051 §6), its list marked
 * `data-play-list` for the form gate (R35). The type filter and, from `lg`,
 * Find (`PlayActionsTools`) ride the column's "Actions" heading line (pin 5).
 * Every heading here is a Slab, so each line stays level 1 (play.md §12).
 *
 * `PlayAwayGroup` (the collapsed group) and `PlayEntryList` are shared with
 * the Downtime column, where the group is the Field actions.
 */

import { lazy, Suspense, useEffect, useRef } from 'react'
import {
  Button,
  Callout,
  EmptyState,
  MiniGrid,
  SearchField,
  Segmented,
  SegmentedOption,
  SlabSection
} from '../components/index'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import { momentCopy } from '../messages/play-moment'
import { PlayActionEntry } from './PlayActionEntry'
import { PlayEndTurnStop } from './PlayEndTurnStop'
import type { ListEntry } from './playActions.model'
import { TYPE_FILTERS } from './playActions.model'
import type { Play } from './situation.model'
import { useFindKey } from './useFindKey'

/** "?"'s sheet, loaded when first asked for (r6 A13). */
const PlayKeysSheet = lazy(() =>
  import('./PlayKeysSheet').then(({ PlayKeysSheet }) => ({ default: PlayKeysSheet }))
)

import type { PlayActions } from './usePlayActions'

/** A list of entries, one contentful Mini each, in the Mini grid. */
export function PlayEntryList({
  entries,
  play,
  actions,
  label
}: {
  entries: readonly ListEntry[]
  play: Play
  actions: PlayActions
  label: string
}) {
  return (
    <MiniGrid label={label} play>
      {entries.map(entry => (
        <PlayActionEntry key={entry.key} entry={entry} play={play} actions={actions} />
      ))}
    </MiniGrid>
  )
}

/** The collapsed group of what is not on hand: "NOT ON HAND ┄┄┄ 3 ⌄". */
export function PlayAwayGroup({
  title,
  entries,
  play,
  actions
}: {
  title: string
  entries: readonly ListEntry[]
  play: Play
  actions: PlayActions
}) {
  if (entries.length === 0) return null
  return (
    <SlabSection title={title} count={entries.length} fold="closed">
      <PlayEntryList entries={entries} play={play} actions={actions} label={title} />
    </SlabSection>
  )
}

/** The seat names an action this list no longer has: say so, and let it go. */
export function PlayOrphanResolve({ actions }: { actions: PlayActions }) {
  const { resolve, resolvingKey, resolvingUntouched } = actions
  const entry = actions.entries.find(e => e.key === resolvingKey)
  // A Use that was only opened, whose action then left the hand (the player
  // switched to Downtime): nothing was rolled or spent, so there is nothing to
  // say. It closes, where a note and a Clear button would stay for no reason.
  const stale = resolve.kind === 'resolve' && entry !== undefined && entry.need !== null
  const onBack = resolve.kind === 'resolve' ? resolve.onBack : undefined
  useEffect(() => {
    if (stale && resolvingUntouched) onBack?.()
  }, [stale, resolvingUntouched, onBack])
  if (resolve.kind === 'idle') return null
  if (resolve.kind === 'orphan') return <OrphanNote text={resolve.text} onClear={resolve.onClear} />
  // Resolving an action this Situation does not put on hand (Downtime began
  // mid-roll): its Mini cannot open, so say so here, and let it go.
  if (entry !== undefined && entry.need === null) return null
  if (stale && resolvingUntouched) return null
  return (
    <OrphanNote
      text={playCopy('isNotOnHandNow', { name: entry?.name ?? playCopy('anAction') })}
      onClear={resolve.onBack}
    />
  )
}

/** An unlabelled note with its one way out. */
function OrphanNote({ text, onClear }: { text: string; onClear: () => void }) {
  return (
    <Callout>
      {text}{' '}
      <Button size="mini" variant="ghost" onClick={onClear}>
        {playCopy('clear')}
      </Button>
    </Callout>
  )
}

/**
 * The type filter and, from `lg`, Find, for the "Actions" Slab's heading
 * line: they wrap under the heading when the column is too narrow for one
 * line (`.su-play-act-head`). Below `lg` the filter leads the pane alone.
 * The slash key jumps to Find, and "?" lists Play's keys (`useFindKey`).
 */
export function PlayActionsTools({ actions, find }: { actions: PlayActions; find: boolean }) {
  // "/" jumps to Find, where there is one (r3 J4).
  const tools = useRef<HTMLDivElement>(null)
  // "?" lists the keys (r6 A13): the sheet loads when first asked for.
  const { keysOpen, closeKeys, said } = useFindKey(tools)
  return (
    <div className="su-play-act-tools" ref={tools}>
      {/* Why a key did nothing, said rather than left silent (r8 A7). */}
      <span role="status" className="su-sr-only">
        {said}
      </span>
      {keysOpen && (
        <Suspense fallback={null}>
          <PlayKeysSheet onClose={closeKeys} />
        </Suspense>
      )}
      <Segmented label={playCopy('filterActionsByType')} size="compact">
        {TYPE_FILTERS.map(type => (
          <SegmentedOption
            key={type}
            pressed={actions.filter === type}
            onClick={() => actions.setFilter(type)}
          >
            {type}
          </SegmentedOption>
        ))}
      </Segmented>
      {find && (
        <SearchField
          aria-label={playCopy('findAnAction')}
          aria-keyshortcuts="/"
          placeholder={playCopy('find')}
          value={actions.find}
          onChange={event => actions.setFind(event.target.value)}
          containerClassName="su-play-act-find"
        />
      )}
    </div>
  )
}

/** A group of what is on hand: Again, the actions, or the controls that close the list. */
type Group = { key: 'again' | 'actions' | 'controls'; label: string; entries: ListEntry[] }

/** An action every pilot has (Repair, Load), kept in its own closed group. */
function isEveryday(entry: ListEntry): boolean {
  return entry.kind === 'action' && entry.action.everyday === true
}

/**
 * What is on hand: the action last finished (`again`) heads it under its own
 * Slab while it is on hand, then every other action as one list in the list's
 * own order, then the Reactor and Mount, which are controls. Empty groups are
 * left out.
 */
function onHandGroups(onHand: readonly ListEntry[], again: string | null): Group[] {
  const first = onHand.find(entry => entry.kind === 'action' && entry.key === again)
  const groups: Group[] = [
    { key: 'again', label: momentCopy('again'), entries: first === undefined ? [] : [first] },
    {
      key: 'actions',
      label: playCopy('actions'),
      entries: onHand.filter(
        entry => entry.kind === 'action' && entry !== first && !isEveryday(entry)
      )
    },
    {
      key: 'controls',
      label: playCopy('reactorAndMount'),
      entries: onHand.filter(entry => entry.kind !== 'action')
    }
  ]
  return groups.filter(group => group.entries.length > 0)
}

export function PlayActionsList({
  play,
  actions,
  head,
  except = null,
  again = null
}: {
  play: Play
  actions: PlayActions
  /** A group's heading: under the column's "Actions" from `lg`, under the page's below it. */
  head: 'h2' | 'h3'
  /** The line that is the Main display's beat (ADR-068), lifted out of the list. */
  except?: string | null
  /** The action last finished here: Again, the list's first line (ADR-068). */
  again?: string | null
}) {
  const listing = actions.onHand.filter(entry => entry.key !== except)
  const groups = onHandGroups(listing, again)
  const everyday = listing.filter(entry => isEveryday(entry) && entry.key !== again)
  const finding = actions.find.trim() !== ''
  // The on-hand list is one Tab stop, the arrows between its actions (r7 B8).
  const listRef = useRef<HTMLDivElement>(null)
  const listed = groups.length > 0
  useEffect(() => {
    const list = listRef.current
    if (!listed || list === null) return
    let stop: (() => void) | null = null
    let gone = false
    void import('./actionsRoveDom.model').then(({ roveList }) => {
      if (!gone) stop = roveList(list)
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [listed])
  return (
    <>
      <PlayOrphanResolve actions={actions} />
      {groups.length === 0 && everyday.length === 0 ? (
        <EmptyState variant="inline" body={playCopy('nothingOnHandMatches')} />
      ) : (
        <div ref={listRef} className="su-play-timings">
          {groups.map(group =>
            // The actions sit under the column's own "Actions": no second heading.
            group.key === 'actions' ? (
              <PlayEntryList
                key={group.key}
                entries={group.entries}
                play={play}
                actions={actions}
                label={group.label}
              />
            ) : (
              <SlabSection
                key={group.key}
                as={head}
                size="mini"
                title={group.label}
                count={group.entries.length}
              >
                <PlayEntryList
                  entries={group.entries}
                  play={play}
                  actions={actions}
                  label={group.label}
                />
              </SlabSection>
            )
          )}
        </div>
      )}
      {everyday.length > 0 && (
        <SlabSection
          // Find opens it, so what it found is seen.
          key={finding ? 'found' : 'everyday'}
          as={head}
          title={playActionsCopy('everydayActions')}
          count={everyday.length}
          fold={finding ? 'open' : 'closed'}
        >
          <PlayEntryList
            entries={everyday}
            play={play}
            actions={actions}
            label={playActionsCopy('everydayActions')}
          />
        </SlabSection>
      )}
      {/* While it is my turn, End my turn is the next stop after the list (r8 A7). */}
      {play.target.gameId !== null && (
        <PlayEndTurnStop gameId={play.target.gameId} pilotId={play.target.pilotId} />
      )}
      <PlayAwayGroup
        title={playCopy('notOnHand')}
        entries={actions.away}
        play={play}
        actions={actions}
      />
    </>
  )
}
