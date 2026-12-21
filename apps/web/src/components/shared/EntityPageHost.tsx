import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefEntity } from 'salvageunion-reference'
import { nameRefIndex, SalvageUnionReference } from 'salvageunion-reference'
import { useGameData } from '../../lib/useGameData'
import { useDetailModal } from '../app'
import type { EntitySurfaceValue } from '../index'
import { EntitySurfaceProvider, PeekHost } from '../index'

/**
 * The app's PAGE OPENER and PEEK (entity display language E4, E5): the surface's
 * `openPage`, so a Mention or a Tag anywhere in the app opens its entity, and
 * the app's one `PeekHost`, so they Peek on hover, focus or long-press.
 *
 * The Page is the detail dialog
 * (`useDetailModal`). Both wait for the whole dataset (`useGameData`): every
 * route but the front door is held for it anyway, and the front door's chips
 * Peek and open cards that read schemas it does not hold for.
 *
 * With the dataset in, its surface also carries the names prose uses
 * (`nameRefs`, the package's `nameRefIndex`, the Reference's own), so the
 * app's rules text links "Pilot Equipment" and "Tech Level" as the Reference
 * does.
 */
export function EntityPageHost({ children }: { children: ReactNode }) {
  const [entity, setEntity] = useState<RefEntity | undefined>(undefined)
  const detail = useDetailModal(entity, { forceModal: true })
  const dataReady = useGameData().ready
  // The dialog's opener is a fresh closure each render; the surface reads the
  // latest through a ref, so it stays one stable value for every consumer.
  const openDetail = useRef(detail.control.onClick)
  useEffect(() => {
    openDetail.current = detail.control.onClick
  })
  const surface = useMemo<Partial<EntitySurfaceValue>>(
    () => ({
      openPage: ref => {
        const found = SalvageUnionReference.isLoaded(ref.schemaName)
          ? (SalvageUnionReference.get(ref.schemaName, ref.id) as RefEntity | undefined)
          : undefined
        if (!found) return
        setEntity(found)
        openDetail.current?.()
      },
      // Built once, from the whole dataset: never from a part of it.
      ...(dataReady ? { nameRefs: nameRefIndex().index } : {})
    }),
    [dataReady]
  )
  return (
    <EntitySurfaceProvider value={surface}>
      {children}
      {dataReady ? (
        <>
          {detail.modal}
          <PeekHost />
        </>
      ) : null}
    </EntitySurfaceProvider>
  )
}
