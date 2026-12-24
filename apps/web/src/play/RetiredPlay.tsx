/**
 * RetiredPlay — where a link to a pilot's Play goes while Play is away
 * (play.md §1): the sheet of the pilot it names.
 *
 * An old link's id may be a mech's (the Worker 301s `/dashboard/<mech id>`
 * here), which opens its pilot's sheet, or its own with no pilot; or a book
 * pilot's, which opens their Starter Kit page. One this browser does not hold
 * is asked of the server; one nobody knows goes to the pilot's sheet, which
 * says so.
 */

import { Navigate } from '@tanstack/react-router'
import { SheetSkeleton } from '../build/sheet/SheetSkeleton'
import { starterTemplate } from '../lib/starterSet/starterTemplates'
import { useGamesQuery } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import { useUnits } from '../replica/units'

export function RetiredPlay({ id }: { id: string }) {
  const { status } = useSync()
  const units = useUnits()
  const book = starterTemplate('pilot', id) !== null
  const heldMech = units.get('mech', id) !== null
  const unheld = !book && !heldMech && units.get('pilot', id) === null
  const asked = unheld && status === 'live'
  const asMech = useGamesQuery('entities.locate', asked ? { kind: 'mech', id } : 'skip')

  if (book) return <Navigate to="/starter/$kind/$id" params={{ kind: 'pilot', id }} replace />
  if (unheld && (status === 'syncing' || (asked && asMech === undefined))) return <SheetSkeleton />
  if (heldMech || asMech) {
    const mech = asMech?.id ?? id
    const pilot = units.softLinks.find(l => l.type === 'mech-to-pilot' && l.from.id === mech)?.to.id
    if (pilot === undefined) return <Navigate to="/mechs/$id" params={{ id: mech }} replace />
    return <Navigate to="/pilots/$id" params={{ id: pilot }} replace />
  }
  return <Navigate to="/pilots/$id" params={{ id }} replace />
}
