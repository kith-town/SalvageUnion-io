/**
 * One encounter — /encounters/:id — the Mediator's prep (ADR-059), on its
 * owner's shelf. The loader waits for the encounters, and the patterns its
 * picker fields; the page reads them from the stores. The sheet's layout comes
 * with them (`kitSheet`).
 */

import { createFileRoute } from '@tanstack/react-router'
import { EncounterPage } from '../../build/prep/EncounterPage'
import { editSearch, useOpenInEdit } from '../../build/prep/useOpenInEdit'
import { SheetSkeleton } from '../../build/sheet/SheetSkeleton'
import { kitSheet } from '../../lib/kitSheet'
import { areaTitle } from '../../lib/pageTitle'
import { routesCopy } from '../../messages/routes'
import { useEncounters, usePatterns } from '../../replica/collections'

export const Route = createFileRoute('/encounters/$id')({
  // From a Game's Prep it opens in Edit (r7 C13).
  validateSearch: editSearch,
  loader: async () => {
    await Promise.all([
      useEncounters.getState().hydrate(),
      usePatterns.getState().hydrate(),
      kitSheet()
    ])
  },
  head: () => ({
    meta: [{ title: areaTitle(routesCopy('mediatorsKit'), routesCopy('encounter')) }]
  }),
  component: EncounterRoute,
  pendingComponent: SheetSkeleton
})

function EncounterRoute() {
  const { id } = Route.useParams()
  const { edit } = Route.useSearch()
  useOpenInEdit(edit)
  return <EncounterPage id={id} />
}
