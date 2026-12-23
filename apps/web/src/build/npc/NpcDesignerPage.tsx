/**
 * NpcDesignerPage — `/npcs/new`, the one NPC designer with two modes
 * (`docs/architecture/npc-builder.md`).
 *
 * "Any NPC | Crawler crew" are the header's tabs (`?view=any|crew`), each a
 * page in the split view:
 *
 *  - **Any NPC**, in the Denizens' navy: the steps from a reference template or
 *    a blank start, the NPC's card filling in under them (`AnyNpcDesigner`).
 *  - **Crawler crew**, in the crawler's pink: a crawler's type and bay slots
 *    down the side, the open one designed and assigned beside them
 *    (`CrewBoard`, `&crawler=&slot=`).
 *
 * Router-agnostic, as `NewEntityScreen` is: the route maps every change onto
 * the URL. Signed out, `NewEntityScreen` shows the sign-in panel instead.
 */

import type { NpcTemplateRef } from 'game-domain/schemas/npc'
import { useCallback, useRef } from 'react'
import { Button } from '../../components/index'
import { useMe } from '../../lib/account/accountApi'
import { npcCopy } from '../../messages/build-npc'
import { isSignedIn } from '../../replica/sync'
import { useSync } from '../../replica/syncContext'
import { AnyNpcDesigner } from './AnyNpcDesigner'
import { CrewBoard } from './CrewBoard'

export type NpcDesignerView = 'any' | 'crew'

type NpcDesignerPageProps = {
  view: NpcDesignerView
  /** `&crawler=<id>` (crew view). */
  crawlerId: string | undefined
  /** `&slot=<bayRef|type>` (crew view). */
  slot: string | undefined
  onViewChange: (view: NpcDesignerView) => void
  onCrewSelect: (next: { crawler?: string | undefined; slot?: string | undefined }) => void
  /** An Any NPC design was saved — go to its sheet. */
  onCreated: (npcId: string) => void
  onCancel: () => void
  /** `&from=<schema>:<slug>` (any view): the denizen to design from. */
  from?: NpcTemplateRef
  /** `&game=<id>` (any view): the Game the NPC is designed for, from its Prep. */
  gameId?: string | undefined
}

export function NpcDesignerPage({
  view,
  crawlerId,
  slot,
  onViewChange,
  onCrewSelect,
  onCreated,
  onCancel,
  from,
  gameId
}: NpcDesignerPageProps) {
  const { status } = useSync()
  const signedIn = isSignedIn(status)
  const me = useMe(signedIn)
  const madeBy = me?.displayName ?? 'you'

  // Each view is a page of its own, as is its wait, so a press takes the pressed
  // tab with it: the tab in its place takes the focus, unless something else has it.
  const pressed = useRef(false)
  const standIn = useCallback((tab: HTMLButtonElement | null) => {
    if (pressed.current && document.activeElement === document.body) tab?.focus()
  }, [])

  const tabs = (
    <nav aria-label={npcCopy('whatToDesign')} className="su-sheet-tabs" data-print="hide">
      {(['any', 'crew'] as const).map(tab => (
        <Button
          key={tab}
          {...(tab === view ? { ref: standIn } : {})}
          size="compact"
          className="su-sheet-tab"
          aria-current={tab === view ? true : undefined}
          onClick={() => {
            pressed.current = true
            onViewChange(tab)
          }}
        >
          {npcCopy(tab === 'any' ? 'anyNpc' : 'crawlerCrew')}
        </Button>
      ))}
    </nav>
  )

  return view === 'crew' ? (
    <CrewBoard
      crawlerId={crawlerId}
      slot={slot}
      madeBy={madeBy}
      onSelect={onCrewSelect}
      tabs={tabs}
    />
  ) : (
    <AnyNpcDesigner
      madeBy={madeBy}
      onCreated={onCreated}
      onCancel={onCancel}
      startFrom={from}
      gameId={gameId}
      tabs={tabs}
    />
  )
}
