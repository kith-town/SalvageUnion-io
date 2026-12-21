/**
 * AssignAndBoardConfirm — the confirm before an unassigned spare is assigned
 * to the player and boarded (ADR-007; `boardMenu.model.ts`), wherever Board is
 * offered: the Mount row and the Situation switch.
 */

import { pilotCallsign } from 'game-domain/pilotLabel'
import { ConfirmDialog } from '../components/app'
import { playCopy } from '../messages/play'
import type { BoardOption } from './boardMenu.model'
import type { Play } from './situation.model'

export function AssignAndBoardConfirm({
  play,
  assigning,
  onClose
}: {
  play: Play
  /** The spare to assign, or null while the confirm is closed. */
  assigning: BoardOption | null
  onClose: () => void
}) {
  return (
    <ConfirmDialog
      open={assigning !== null}
      onOpenChange={open => {
        if (!open) onClose()
      }}
      title={playCopy('assignAndBoard')}
      body={
        assigning === null
          ? ''
          : playCopy('assignAndBoardBody', {
              name: assigning.name,
              pilot: play.pilot ? pilotCallsign(play.pilot) : playCopy('yourPilot')
            })
      }
      confirmLabel={
        assigning === null
          ? playCopy('assignAndBoard')
          : playCopy('assignAndBoard2', { name: assigning.name })
      }
      onConfirm={() => {
        if (assigning !== null) play.assignAndBoard(assigning)
        onClose()
      }}
    />
  )
}
