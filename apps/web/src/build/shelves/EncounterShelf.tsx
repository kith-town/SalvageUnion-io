/**
 * EncounterShelf — the Builder's Encounters (ADR-059): the Mediator's
 * prep, each an opposition, tables to hand and notes, run later from a Game's
 * Play. User-made and only ever its maker's, so dashed and "Only me".
 *
 * "+ New encounter" makes a blank one and opens it; each item's "⋯" menu has
 * Open, Make a copy and Delete…. A copy only adds, so it runs at once and its
 * toast opens it (`makeACopy`, as a unit's does); Delete asks through the
 * page's one confirm.
 */

import type { Encounter } from 'game-domain/schemas/encounter'
import type { HeaderMenuItem } from '../../components/index'
import { Button } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { makeACopy } from '../../lib/copiedToast'
import { namesOn } from '../../lib/copyEntity'
import { useHydrateOnMount } from '../../lib/entities/useHydrateEntities'
import { runWrite } from '../../lib/runWrite'
import { encounterReading } from '../../lib/shelves/shelfItems'
import { buildPrepCopy } from '../../messages/build-prep'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { useEncounters } from '../../replica/collections'
import { useSync } from '../../replica/syncContext'
import { deleteEncounterNow } from '../prep/deleteEncounter.model'
import { blankEncounter, encounterCopy, encounterHref } from '../prep/encounter.model'
import { typeNameOnArrival } from '../sheet/nameOnArrival.model'
import { ShelfLedger } from './ShelfLedger'

export function EncounterShelf({
  games
}: {
  /** The viewer's Games, to name the one an encounter is prepared for. */
  games?: readonly { _id: string; name: string }[] | undefined
}) {
  const { canWrite } = useSync()
  const go = useGo()
  const hydrated = useHydrateOnMount(() => useEncounters.getState().hydrate())
  const encounters = useEncounters(s => s.encounters)

  /** Write verbs exist only where a write could land. */
  const writable = (run: () => void): (() => void) | undefined => (canWrite ? run : undefined)

  function menu(encounter: Encounter): HeaderMenuItem[][] {
    return [
      [
        { id: 'open', label: 'Open', onSelect: () => go(encounterHref(encounter.id)) },
        {
          id: 'copy',
          label: buildPrepCopy('makeACopy'),
          onSelect: writable(
            () =>
              void makeACopy({
                name: encounter.name,
                make: async () => {
                  const shelf = useEncounters.getState()
                  const created = await shelf.create(
                    encounterCopy(encounter, namesOn(shelf.encounters))
                  )
                  return {
                    name: created.name,
                    href: encounterHref(created.id),
                    exists: () =>
                      useEncounters.getState().encounters.some(held => held.id === created.id)
                  }
                },
                go
              })
          )
        }
      ],
      [
        {
          id: 'delete',
          // At once: its notice's Undo is the way back.
          label: buildShelvesCopy('deleteNow'),
          tone: 'danger',
          onSelect: writable(() => runWrite(() => deleteEncounterNow(encounter.id)))
        }
      ]
    ]
  }

  async function newEncounter() {
    const created = await useEncounters.getState().create(blankEncounter())
    // A blank encounter has nothing to read: it opens in Edit, its name selected (r8 C2).
    typeNameOnArrival(created.id)
    go(encounterHref(created.id))
  }

  return (
    <ShelfLedger
      id="shelf-encounters"
      title={buildPrepCopy('encounters')}
      tone="adversary"
      columns={[
        { key: 'game', label: 'Campaign', kind: 'text' },
        { key: 'opp', label: buildPrepCopy('opposition'), kind: 'figure' },
        { key: 'tables', label: buildPrepCopy('pinnedTables'), kind: 'figure' }
      ]}
      action={
        <Button
          variant="default"
          size="compact"
          disabled={!canWrite}
          onClick={() => runWrite(newEncounter)}
        >
          {buildPrepCopy('addEncounter')}
        </Button>
      }
      empty={hydrated ? buildPrepCopy('noEncounters') : ''}
      rows={encounters.map(e => ({
        id: e.id,
        name: e.name,
        href: encounterHref(e.id),
        cells: [
          games?.find(g => g._id === e.gameId)?.name ?? '',
          String(encounterReading(e).value),
          String(e.tables.length || '')
        ],
        menu: menu(e)
      }))}
    />
  )
}
