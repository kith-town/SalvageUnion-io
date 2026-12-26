/**
 * DeleteGameDialog — the confirm that stands between a Mediator and the end
 * of a campaign.
 *
 * ## Why it is shared rather than written at each surface
 *
 * Deleting is offered from the hub's "End this game" panel. The consequences
 * are the *whole content* of this dialog, so it is kept as its own component
 * rather than inlined there: it is the one statement of where a crew's builds
 * go, and must not drift from what `games.destroy` actually does.
 *
 * ## Two lines: what goes for good, and what stays
 *
 * Deleting a Game destroys the *table* and nothing anybody built: pilots and
 * mechs fall back to their owners' Builder, and the crawler plus anything
 * unassigned comes to whoever is doing the deleting. What does not survive is
 * the crew list, the invite link, and the Campaign's notes, session plans and
 * log. The field's units are copies made for a fight and end with the Game
 * (`roster.disband`); the NPCs and encounters they were drawn from stay with
 * their maker (MD3-03).
 *
 * ## A template's untouched units can go with it (MD2-02)
 *
 * A Game made from a template arrives with units nobody built. Where any is
 * still as it came (unassigned, unchanged), the dialog asks "Also delete the
 * 13 units it came with?". It arrives unticked, the safe side (MD4-11):
 * left so they come to the Mediator's Builder, as the Kept line says (MD4-10).
 * One somebody was handed or changed is theirs: it is never among those
 * counted, and goes to a Builder as before.
 *
 * What moves to the Mediator is reported once, in the toast that says the
 * Game is deleted, never as a line per unit: their arrival is the Mediator's
 * own doing (`handedBack`).
 *
 * The dialog itself is the UI library's `ConfirmDialog`, which owns the pending
 * state, keeps the dialog open on a failure, and starts focus on Cancel. This
 * file owns only the words.
 */

import { PRODUCT } from 'game-domain/product'
import { useState } from 'react'
import { ConfirmDialog } from '../../components/app'
import { Checkbox, toast } from '../../components/index'
import { useMyPerson } from '../../lib/auth/session'
import { failureMessage } from '../../lib/connection/useServerAction'
import { handedBack } from '../../lib/games/assignmentNotices'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import { useGamesCall } from '../../replica/roomCalls'
import { leavingOnPurpose } from '../tableNotices.model'

/** The little a confirm needs to know: what it is ending, and how big it is. */
type DeletableGame = {
  _id: string
  name: string
  crawlerName: string | null
  /** A template Game's units: how many it came with are here, and how many nobody has touched. */
  templateUnits?: { came: number; untouched: number } | undefined
}

type Props = {
  /** `null` closes the dialog; a game opens it. Lets one dialog serve a list. */
  game: DeletableGame | null
  onClose: () => void
  /**
   * Called after the server confirms the deletion, never optimistically.
   *
   * The hub uses it to show Shelves before its `games.get` resolves to `null`
   * and renders "you are not in this game". Passing the intent in keeps this
   * component ignorant of what the caller shows next.
   */
  onDeleted?: () => void
}

const unitCount = (n: number) => `${n} ${n === 1 ? 'unit' : 'units'}`

export function DeleteGameDialog({ game, onClose, onDeleted }: Props) {
  const destroy = useGamesCall('games.destroy')
  const viewerId = useMyPerson()
  // What is unassigned comes to the Mediator: counted for the one toast that says so.
  const listing = useGameListing(game?._id ?? null)
  const came = game?.templateUnits?.came ?? 0
  const untouched = game?.templateUnits?.untouched ?? 0
  // Unticked until the Mediator ticks it: deleting more is never the default (MD4-11).
  const [chosen, setChosen] = useState(false)
  const also = untouched > 0 && chosen

  async function handleConfirm() {
    if (game === null) return
    // Their own doing: `TableNotices` does not tell them the Game is gone.
    const undo = leavingOnPurpose(game._id)
    // Nor is each unit that comes to them announced: one toast reports the move (MD4-10).
    const free = [...(listing?.pilots ?? []), ...(listing?.mechs ?? [])].filter(
      unit => unit.ownerId === null
    )
    // The untouched ones a tick deletes are among the free ones, the crawler included.
    const left = free.length + (listing?.crawlers.length ?? 0)
    const coming = listing === undefined ? 0 : Math.max(0, left - (also ? untouched : 0))
    const quiet = viewerId === null ? [] : free.map(unit => handedBack(unit._id))
    try {
      await destroy({ gameId: game._id, ...(also ? { dropTemplateUnits: true } : {}) })
    } catch (err) {
      undo()
      for (const again of quiet) again()
      throw err
    }
    // It landed, said back to whoever did it (r3 A4).
    toast.success(
      coming > 0
        ? playGamesCopy('gameDeletedMoved', {
            game: game.name,
            count: unitCount(coming),
            build: PRODUCT.build
          })
        : playGamesCopy('gameDeleted', { game: game.name })
    )
    // The dialog then closes itself, through `onOpenChange(false)` → `onClose`.
    onDeleted?.()
  }

  return (
    <ConfirmDialog
      open={game !== null}
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={playGamesCopy('delete', { value: game?.name ?? '' })}
      tone="danger"
      confirmLabel={playGamesCopy('deleteGame')}
      pendingLabel={playGamesCopy('deleting')}
      onConfirm={handleConfirm}
      // A refusal (`RoomDeclined`) carries wording the server chose for the
      // player. Anything else does not,
      // and rendering `String(err)` would show a redacted stack, so it gets a
      // generic line and an operator report instead. Either way the dialog
      // stays open with the reason on it; closing silently would look like the
      // game had been deleted.
      describeError={err => failureMessage(err, playGamesCopy('gameDeleteFailed'))}
      loss={{
        gone: playGamesCopy('whatACampaignTakes'),
        kept: also
          ? playGamesCopy('theRestGoesHome', { build: PRODUCT.build })
          : game?.crawlerName
            ? playGamesCopy('whatACampaignLeaves', {
                yours: game.crawlerName,
                build: PRODUCT.build
              })
            : playGamesCopy('whatACampaignLeavesNoCrawler', { build: PRODUCT.build })
      }}
      body={
        untouched > 0 && (
          // The words name the tick and toggle it (`Checkbox words`, R16).
          <Checkbox
            checked={also}
            onChange={event => setChosen(event.target.checked)}
            words={
              untouched === came
                ? playGamesCopy('alsoDeleteTemplateUnits', { count: unitCount(untouched) })
                : playGamesCopy('alsoDeleteUntouchedUnits', { count: unitCount(untouched) })
            }
          />
        )
      }
    />
  )
}
