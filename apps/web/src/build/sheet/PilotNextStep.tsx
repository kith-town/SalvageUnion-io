/**
 * PilotNextStep — over the first page of a player's own finished pilot, while
 * they are in no Campaign: start one, open an invite link, or "I play solo",
 * which stops the asking (the kit's `<st-next-step>`, the same on every game
 * site). Nothing signed out, on paper, or beside another sheet.
 */

import { invitePath } from 'game-domain/entityKinds'
import { NextStep } from 'kithtown/kith/ui/react/next-step'
import { useGo } from '../../components/shared/useGo'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useSheetInset } from './sheetInset.model'
import { useSheetTab } from './sheetTab.model'

/** A section's gap over the page's first. */
const ABOVE_THE_PAGE = { marginBottom: 'var(--space-24)' } as const

export function PilotNextStep() {
  const tab = useSheetTab()
  const inset = useSheetInset() !== null
  const go = useGo()
  const live = useSync().status === 'live'
  const shown = live && tab === 'sheet' && !inset
  const games = useGamesQuery('games.listMine', shown ? {} : 'skip')
  if (!shown || games === undefined || games.length > 0) return null
  return (
    <div data-print="hide" style={ABOVE_THE_PAGE}>
      <NextStep
        start="/campaigns/"
        onStJoin={event => {
          event.preventDefault()
          go(invitePath(event.detail.code))
        }}
      />
    </div>
  )
}
