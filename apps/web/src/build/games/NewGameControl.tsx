/**
 * "+ New Game" — the way to start a Game (ADR-030): a button on the Play hub
 * (ADR-052 §4), never in Build.
 *
 * One dialog that starts a table by name, empty or, from the Starter Kit
 * (`StarterKit`), with the Starter Set's crew in it (`template`).
 * Joining somebody else's Game is not here: a Game is joined from an invite
 * link, never a typed code, so this dialog has no code door. The link opens `/play/invite/$token`, which does the joining.
 *
 * A new Game opens on its own page in Play (`/play/games/$gameId`) as the
 * dialog closes, so the next thing on screen is the new table.
 *
 * ## Kith.town first
 *
 * Campaigns are kept on Kith.town, so the button asks there before it opens
 * the dialog (`useLinkToKith`): the first time, whether to link their account;
 * after that only which campaign, if they run any there that is on no game site.
 *
 * ## Connected only
 *
 * A Game is shared state on the server of record, which a signed-out visitor
 * has no account on and a Disconnected session cannot write. The Games hooks
 * live in a child mounted only once the mode is Connected, so the signed-out
 * hub has no game UI at all.
 */

import { gamePath } from 'game-domain/entityKinds'
import type { CSSProperties, RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import { FieldError } from '../../components/app'
import { Button, Field, Input, ModalShell, SlabSection, Text, tokens } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { useServerAction } from '../../lib/connection/useServerAction'
import { buildGamesCopy } from '../../messages/build-games'
import { TableNameField } from '../../play/games/TableNameField'
import { useTableName } from '../../play/games/useTableName'
import type { GameCallArgs } from '../../replica/roomCalls'
import { useGamesCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { LinkToKith } from './LinkToKith'
import type { KithTable } from './useLinkToKith'
import { useLinkToKith } from './useLinkToKith'

/** The room's cap on a Game's name (`rooms/game/roster.ts`). */
const NAME_LIMIT = 80

type TemplateId = GameCallArgs<'templates.createGame'>['templateId']

const BODY = {
  backgroundColor: tokens.themed.surface,
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[24],
  padding: tokens.space[20]
} satisfies CSSProperties

/** A field and its button on one line, wrapping on a phone. */
const ROW = {
  alignItems: 'flex-end',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[12]
} satisfies CSSProperties

const GROW = { flex: '1 1 12rem', minWidth: 0 } satisfies CSSProperties

/** The crew a Game starts with, and the name it is given unless its starter types another. */
export type NewGameTemplate = { id: TemplateId; name: string }

type NewGameDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Made for something already on screen (a move's "where to"): stay there, the new Game listed. */
  stay?: boolean
  /** The Kith.town campaign they picked for it, whose name it takes; null for a new one. */
  picked: KithTable | null
  /** The premade crew it starts with, from the Starter Kit; none for an empty table. */
  template?: NewGameTemplate | undefined
  /** What opened it: focus goes back there, not to the Kith.town dialog closed on the way. */
  opener: RefObject<HTMLButtonElement | null>
}

function ConnectedNewGameDialog({
  open,
  onOpenChange,
  stay = false,
  picked,
  template,
  opener
}: NewGameDialogProps) {
  const create = useGamesCall('games.create')
  const createFromTemplate = useGamesCall('templates.createGame')
  const go = useGo()

  // The suggested name is a real value, so Create works from the start (r7 C15, LG7-04).
  const suggested = template?.name ?? buildGamesCopy('unionCrawler430')
  const [name, setName] = useState(suggested)
  // How the table will call its maker, asked here once and filled in (r7 C1).
  const you = useTableName()
  // Typing starts in the name, never on Close (MD2-04).
  const nameField = useRef<HTMLInputElement | null>(null)
  const start = useServerAction(
    // The creator is the Game's Mediator, its GM, until they hand it over.
    async (from: { name: string; campaignId?: string }) => {
      await you.keep()
      return template === undefined
        ? create(from)
        : createFromTemplate({ templateId: template.id, ...from })
    },
    { failure: buildGamesCopy('gameNotCreated') }
  )
  const { canWrite } = useSync()
  const { pending, error } = start
  // A picked campaign's name is Kith.town's, whichever way the Game starts.
  const called = picked?.name.slice(0, NAME_LIMIT) ?? name
  const busy = pending || !canWrite

  // A dialog opened afresh shows no failure from the last time.
  const { clearError } = start
  useEffect(() => {
    if (open) clearError()
  }, [open, clearError])

  /** Open the new Game's own page; the dialog has done its job. */
  function enter(gameId: string) {
    if (!stay) go(gamePath(gameId))
    setName(suggested)
    onOpenChange(false)
  }

  async function startGame() {
    const result = await start.run({
      name: called,
      ...(picked === null ? {} : { campaignId: picked.campaignId })
    })
    if (result.ok) enter(result.value)
  }

  return (
    <ModalShell
      open={open}
      onOpenChange={onOpenChange}
      title={buildGamesCopy('newGame')}
      initialFocus={nameField}
      finalFocus={opener}
    >
      <div style={BODY}>
        <TableNameField name={you} />
        <Text variant="hint">{buildGamesCopy('youMediate')}</Text>
        <Text variant="hint">
          {picked === null
            ? buildGamesCopy('keptOnKith')
            : buildGamesCopy('pickedOnKith', { name: picked.name })}
        </Text>
        <SlabSection as="h3" id="new-game-start" title={buildGamesCopy('startAGame')}>
          <div style={ROW}>
            <div style={GROW}>
              <Field label={buildGamesCopy('gameName')}>
                <Input
                  ref={nameField}
                  aria-label={buildGamesCopy('newGameName')}
                  value={called}
                  readOnly={picked !== null}
                  // The suggestion goes as the first key is typed.
                  onFocus={e => e.currentTarget.select()}
                  maxLength={NAME_LIMIT}
                  onChange={e => setName(e.target.value)}
                  // The cursor starts here, so Enter is Create (LG3-10).
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !busy && called.trim().length > 0) {
                      void startGame()
                    }
                  }}
                />
              </Field>
            </div>
            <Button
              variant="primary"
              size="full"
              disabled={busy || called.trim().length === 0}
              onClick={() => void startGame()}
            >
              {buildGamesCopy('create')}
            </Button>
          </div>
        </SlabSection>

        <Text variant="hint">{buildGamesCopy('joiningAFriendsGameOpen')}</Text>

        <FieldError>{error}</FieldError>
      </div>
    </ModalShell>
  )
}

/**
 * "+ New Game" and its dialog; nothing at all outside Connected mode, but for
 * a dialog already open, which a dropped line leaves with what was typed. With
 * `stay` the new Game does not open: whoever asked (Move to a Game… with no
 * Game to move to, r4 E15) lists it and carries on.
 */
export function NewGameControl({
  stay = false,
  size = 'compact',
  template
}: {
  stay?: boolean
  template?: NewGameTemplate
  size?: 'compact' | 'full'
}) {
  const { status } = useSync()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<KithTable | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const link = useLinkToKith(table => {
    setPicked(table)
    setOpen(true)
  })
  if (status !== 'live' && !((open || link.open) && status === 'offline')) return null
  return (
    <>
      {/* A make (+ New) is outlined wherever it stands (ruleset §3.14). */}
      <Button
        ref={opener}
        variant="default"
        size={size}
        aria-busy={link.pending}
        onClick={link.ask}
      >
        {buildGamesCopy('newGame2')}
      </Button>
      <LinkToKith link={link} />
      <ConnectedNewGameDialog
        open={open}
        onOpenChange={setOpen}
        stay={stay}
        picked={picked}
        template={template}
        opener={opener}
      />
    </>
  )
}
