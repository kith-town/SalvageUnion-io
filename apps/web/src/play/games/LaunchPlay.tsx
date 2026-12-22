/**
 * LaunchPlay — a member's way into Play for a pilot from the Game hub: the
 * Game's door in its band (`GameBand`'s `actions`), **Open table**, or **Join
 * session** while a group session is live, and a dialog that asks which pilot
 * to play, its act the door and the pilot ("Open table as GHOST"). The Mediator's own way in is the band's
 * **Mediate** link; a Mediator who also plays a pilot here gets Play beside it,
 * and one who plays none sees no Play (`onlyWithPilots`).
 *
 * The button is always there: Play runs a Game with or without a Mediator
 * (ADR-051 §4).
 *
 * ## One choice: the pilot
 *
 * Only the pilots assigned to you are yours to play, so only those are
 * offered: a crewmate's and an unassigned one stay on the Crew list, where
 * their sheets open and a free one is assigned first. With exactly one, there
 * is nothing to choose and the button opens Play for it, also when it was
 * pressed before the pilots had answered. With several, the
 * dialog (`PickDialog`) lists them, each its Compact in select mode (EDL
 * "Modes"), in the roster's own order, the first chosen. Nothing else is
 * asked: the mech and the crawler follow from the pilot's own assignments once
 * Play opens. A viewer with none gets the dialog's empty state saying so, and
 * the ways to have one: a new Pilot, or a copy of a Starter Set one, which
 * takes its seat at once.
 *
 * Play opens the pilot from the replica (`PlayGate`), so a pilot it does not
 * hold yet is not offered either.
 *
 * Connected only: `GameHub` mounts it, and `Roster` mounts the hub only when
 * the mode is Connected, so every hook below has a provider.
 */

import { useRouter } from '@tanstack/react-router'
import { pilotCallsign } from 'game-domain/pilotLabel'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { PickDialog } from '../../components/app'
import { Button } from '../../components/index'
import { useHydrateEntities, usePilots } from '../../lib/entities'
import type { RosterRow } from '../../lib/games/gameRoster'
import { ownableRows } from '../../lib/games/gameRoster'
import { unitRowModel } from '../../lib/units/unitModel'
import { newInGameHref } from '../../lib/wizard/fromGame'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import { useViewerId } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useTableRead } from '../../replica/useTable'
import { sessionDoor, sessionDoorAs } from '../sessionDoor.model'
import { OwnerSeal } from './OwnerSeal'

// Only a viewer with no Pilot here needs the Starter Set's templates.
const StarterHere = lazy(() => import('./StarterHere').then(m => ({ default: m.StarterHere })))

/** The pilot a viewer is offered first: their first, in the roster's order. */
function preselect(pilots: readonly RosterRow[]): string | null {
  return pilots[0]?.serverId ?? null
}

export function LaunchPlay({
  gameId,
  gameName = null,
  onlyWithPilots = false,
  live = false,
  door: roleDoor = false
}: {
  gameId: string
  /** Said when a Starter Set Pilot is copied in. */
  gameName?: string | null
  /** Show nothing until this browser holds one of the Game's pilots (the Mediator's Play). */
  onlyWithPilots?: boolean
  /** A group session is live: the chip reads Join session. */
  live?: boolean
  /** Play is this viewer's door, the band's one rust button. */
  door?: boolean
}) {
  // Probed rather than required, as `GameRoster` and `AppLink` do: component
  // tests render the hub without a RouterProvider.
  const router = useRouter({ warn: false })
  const { canWrite } = useSync()
  const [open, setOpen] = useState(false)
  // The player's own pick. Until they make one, the selection follows
  // `preselect`, so a listing that answers after the picker opened still
  // arrives with their pilot chosen.
  const [picked, setPicked] = useState<string | null>(null)
  // The door was pressed while the pilots were still loading.
  const [waiting, setWaiting] = useState(false)
  // A Starter Set copy is under way: its Pilot is listed before its Mech is assigned.
  const [copying, setCopying] = useState(false)

  // The same three questions `GameRoster` asks, so the Worker answers both from
  // one subscription each.
  const viewerId = useViewerId()
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  // What this browser holds decides what may be offered: see the header.
  useHydrateEntities(['pilot'])
  const localPilots = usePilots()

  const mine = ownableRows({
    kind: 'pilot',
    rows: listing?.pilots ?? [],
    viewerId,
    members: members ?? [],
    localIds: new Set(localPilots.map(p => p.id))
  }).filter(row => row.owner?.mine === true)
  const pilots = mine.filter(row => row.localId !== null)
  // Sure of it: before the viewer is known, or their Pilot is held, it only looks so.
  const noPilot = listing !== undefined && viewerId !== null && mine.length === 0
  const selected = picked ?? preselect(pilots)
  const chosen = pilots.find(row => row.serverId === selected) ?? null
  // One pilot of yours is no choice (LG-24).
  const only = listing !== undefined && pilots.length === 1 ? (pilots[0] ?? null) : null

  function play(row: RosterRow | null) {
    if (row?.localId == null) return
    enter(row.localId)
  }

  /** `id` is the local one, which `PlayGate` looks the pilot up by. */
  function enter(id: string) {
    setOpen(false)
    setWaiting(false)
    void router?.navigate({ to: '/pilots/$id/play', params: { id } })
  }

  // Closed or left while a copy was on its way: it is made, but takes nobody anywhere.
  const asking = useRef(false)
  useEffect(() => {
    asking.current = open
    return () => {
      asking.current = false
    }
  }, [open])
  function enterCopy(id: string): boolean {
    if (!asking.current) return false
    enter(id)
    return true
  }

  // The answer a press was waiting on shows one pilot of yours: in it goes,
  // with no second press on a dialog that has nothing to choose.
  const goIn = waiting && open && !copying ? (only?.localId ?? null) : null
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires on the answer, not on `play`'s identity
  useEffect(() => {
    if (goIn !== null) play(only)
  }, [goIn])

  // Nothing until the crew is known: a button that appears and then vanishes
  // when the members answer would be worse than a beat of nothing.
  if (members === undefined) return null
  if (onlyWithPilots && pilots.length === 0) return null

  // The door's one name (glossary §9): Join session while one is live, else
  // Open table; the dialog's act adds the pilot.
  const door = sessionDoor(live)

  function openPicker() {
    if (only !== null && !copying) return play(only)
    setPicked(null)
    setOpen(true)
    // Pressed before the pilots answered: the press still means "take me in".
    setWaiting(listing === undefined)
  }

  const launch = () => play(chosen)

  return (
    <>
      {/* Play is rust only as its role's door (§1.9): the one act whose look
          the viewer's role picks, so act-twin reads past it. */}
      <Button
        variant={roleDoor ? 'primary' : 'ink'}
        size="compact"
        data-role-door=""
        data-rail-door={roleDoor ? '' : undefined}
        onClick={openPicker}
      >
        {door}
      </Button>
      <PickDialog
        open={open}
        onOpenChange={setOpen}
        title={door}
        description={playGamesCopy('chooseThePilotToPlay')}
        loading="pilots"
        groups={
          listing === undefined
            ? undefined
            : [
                {
                  key: 'pilots',
                  choices: pilots.map(row => ({
                    id: row.serverId,
                    label: row.name,
                    model: unitRowModel({ kind: 'pilot', name: row.name }),
                    // Who holds it, right of the name (ruleset §7.2), as the roster says it.
                    labels:
                      row.owner === null ? undefined : (
                        <OwnerSeal
                          owner={row.owner}
                          assignable={false}
                          disabled
                          onAssign={() => undefined}
                        />
                      )
                  }))
                }
              ]
        }
        empty={playGamesCopy('noneOfThisGamesPilots')}
        // No Pilot of yours: the ways to have one, and a copy goes straight in.
        doors={
          !noPilot || !canWrite ? undefined : (
            <>
              <Button href={newInGameHref('/pilots/new', gameId)} variant="default" size="compact">
                {playGamesCopy('newPilot')}
              </Button>
              <Suspense fallback={null}>
                <StarterHere
                  gameId={gameId}
                  gameName={gameName}
                  onCopying={setCopying}
                  onCopied={enterCopy}
                />
              </Suspense>
            </>
          )
        }
        pending={copying}
        selected={selected}
        onSelect={setPicked}
        // The pick is a pilot, so its act says the door and who (glossary §9).
        confirmLabel={chosen === null ? door : sessionDoorAs(live, pilotCallsign(chosen.body))}
        confirm={chosen === null ? undefined : launch}
      />
    </>
  )
}
