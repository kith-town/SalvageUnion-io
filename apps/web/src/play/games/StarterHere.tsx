/**
 * StarterHere — the Starter Set in place, where a player has no Pilot to bring
 * (the empty "Bring into this Game" dialog, r5 B18) or to play (Open table's):
 * each Starter Set Pilot a button that copies them, with the Mech their book
 * pairs them with already assigned, straight into this Game. The notice names
 * the copy and carries its Undo. Its own file, imported only once an empty
 * dialog opens: the Starter Set's templates are not the Game page's to load.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Button, Text, toast, tokens } from '../../components/index'
import { failureMessage } from '../../lib/connection/useServerAction'
import { chassisFact, pilotFact } from '../../lib/shelves/shelfItems'
import { copyStarterPilot, starterMechOf, undoCopies } from '../../lib/starterSet/copyStarter'
import { starterRoster } from '../../lib/starterSet/starterTemplates'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { playGamesCopy } from '../../messages/play-games'

/** The Starter Set's own crew. */
const CREW = starterRoster('starter-set')

const HERE = {
  display: 'flex',
  flexBasis: '100%',
  flexDirection: 'column',
  gap: tokens.space[8]
} satisfies CSSProperties

const PILOTS = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

const PILOT = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8],
  justifyContent: 'space-between'
} satisfies CSSProperties

/** "Hacker, drives a Mule": who a Starter Set Pilot is, by class and chassis. */
function whoIs(pilot: Pilot): string {
  const paired = starterMechOf(pilot.id)?.id
  const mech = CREW.mechs.find(m => m.id === paired)
  const chassis = mech === undefined ? undefined : chassisFact(mech.chassisRef)
  const who = pilotFact(pilot) ?? ''
  return chassis === undefined ? who : playGamesCopy('starterHereWho', { who, chassis })
}

export function StarterHere({
  gameId,
  gameName,
  onCopying,
  onCopied
}: {
  gameId: string
  gameName: string | null
  /** A copy is on its way (three rows, the Pilot's first), or has ended. */
  onCopying?: (copying: boolean) => void
  /**
   * The copy is made, by its id: the dialog closes. Answers whether its sheet
   * is now on screen, where the notice has no Undo to delete it from under the player.
   */
  onCopied: (pilotId: string) => boolean
}) {
  const [copying, setCopying] = useState(false)
  const where = gameName ?? playGamesCopy('thisGame')

  async function copy(templateId: string, name: string) {
    const mech = starterMechOf(templateId)
    const what =
      mech === null ? name : buildStarterSetCopy('pilotAndMech', { name, mech: mech.name })
    setCopying(true)
    onCopying?.(true)
    try {
      const made = await copyStarterPilot(templateId, { kind: 'game', gameId })
      const shown = onCopied(made.id)
      toast.success(
        buildStarterSetCopy('copiedTo', { name: what, label: where }),
        shown
          ? undefined
          : {
              action: {
                label: buildStarterSetCopy('undo'),
                onClick: () =>
                  void undoCopies([
                    { kind: 'pilot', id: made.id },
                    ...(made.mech === null ? [] : [{ kind: 'mech' as const, id: made.mech.id }])
                  ]).then(() => toast.success(buildStarterSetCopy('copyUndone', { name: what })))
              }
            }
      )
    } catch (err) {
      toast.error(failureMessage(err, buildStarterSetCopy('notCopied', { name })))
    } finally {
      setCopying(false)
      onCopying?.(false)
    }
  }

  return (
    <div style={HERE}>
      <Text variant="note">{playGamesCopy('starterHere')}</Text>
      <ul style={PILOTS}>
        {CREW.pilots.map(pilot => (
          <li key={pilot.id} style={PILOT}>
            <span>{whoIs(pilot)}</span>
            <Button
              variant="default"
              size="compact"
              disabled={copying}
              aria-label={playGamesCopy('starterHereCopy', { name: pilot.name })}
              onClick={() => void copy(pilot.id, pilot.name)}
            >
              {playGamesCopy('starterHereButton', { name: pilot.name })}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
