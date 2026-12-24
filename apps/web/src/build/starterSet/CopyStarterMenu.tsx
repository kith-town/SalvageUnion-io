/**
 * "Make a copy" of one book build, on its sheet's band (`MakeACopy`). One name
 * for one act, and it copies at once (r5 B18): nothing is lost by copying, so
 * its notice carries an Undo rather than a confirm asking first.
 *
 * A player with nowhere to copy to but the Training Bay gets a button; one in a
 * Game gets the same words as a menu of where (the Training Bay, or one of
 * their Games). A pilot brings the mech their book pairs them with, already
 * assigned (`copyStarterPilot`), and the notice names both. The player lands
 * on the copy, in Sheet mode: a fresh copy is read before it is edited (r5 C13).
 *
 * The destinations are the ones a build of that kind may be **moved** to
 * (`moveDestinations`, which mirrors the server's ADR-037 rules): a pilot or
 * mech into your shelves or any Game the player belongs to, a crawler into your shelves
 * or a Game they run. A copy lands exactly where a move could have put it, so
 * the server accepts it for the same reasons.
 *
 * Connected only. Signed out the control is absent and the surface says to sign
 * in: a copy is a write, and building needs an account (ADR-034 as amended).
 */

import { SHELF } from 'game-domain/container'
import type { SheetKind } from 'game-domain/entityKinds'
import { useState } from 'react'
import { Button, HeaderMenu } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { moveDestinations } from '../../lib/games/gameRoster'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { serializeContainer } from '../entityContainer/containerKey.model'
import type { StarterDestination } from './copyStarterTo.model'
import { copyStarterTo } from './copyStarterTo.model'

type CopyStarterMenuProps = {
  kind: SheetKind
  templateId: string
  name: string
  size?: 'mini' | 'full'
  className?: string
}

function ConnectedCopyStarterMenu({
  kind,
  templateId,
  name,
  size = 'mini',
  className
}: CopyStarterMenuProps) {
  const games = useGamesQuery('games.listMine', {})
  const go = useGo()
  const [copying, setCopying] = useState(false)
  const destinations = moveDestinations({ kind, current: SHELF, games: games ?? [] })

  async function copyTo(target: StarterDestination) {
    setCopying(true)
    await copyStarterTo({ kind, templateId, name }, target, go)
    setCopying(false)
  }

  const label = buildStarterSetCopy('makeACopy')
  // On a page of builds each control names its own; the sheet's is the only one.
  const named = size === 'mini' ? buildStarterSetCopy('makeACopyOfName', { name }) : undefined
  const [only] = destinations
  if (destinations.length === 1 && only !== undefined) {
    return (
      <Button
        variant={size === 'full' ? 'primary' : 'default'}
        size={size}
        className={className}
        aria-label={named}
        disabled={copying}
        onClick={() => void copyTo(only)}
      >
        {label}
      </Button>
    )
  }
  return (
    <HeaderMenu
      variant="button"
      size={size}
      className={className}
      trigger={label}
      label={named ?? label}
      disabled={copying}
      sections={[
        destinations.map(d => ({
          id: serializeContainer(d.container),
          label: d.label,
          onSelect: () => void copyTo(d)
        }))
      ]}
    />
  )
}

export function CopyStarterMenu(props: CopyStarterMenuProps) {
  const { status } = useSync()
  if (status !== 'live') return null
  return <ConnectedCopyStarterMenu {...props} />
}
