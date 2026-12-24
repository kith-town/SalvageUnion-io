/**
 * A Game's Discord channel dialog (play.md §7), opened from the ⋯ menu of The
 * Game: what is bound now, and the way to bind one, which only its Mediator is
 * offered (`mayBindChannel`): the picker here (`GameChannelPicker`), or
 * `/su bind` run in the channel.
 */

import { Copy } from 'lucide-react'
import type { CSSProperties } from 'react'
import { CopiedIcon, CopiedStatus, useCopied } from '../components/app'
import { Button, Callout, ModalShell, tokens } from '../components/index'
import { iconSize } from '../design/tokens'
import { DISCORD_INSTALL_URL } from '../lib/constants'
import { inlineCode } from '../lib/docPageStyles'
import { formatDateTime } from '../lib/formatDate'
import { playCopy } from '../messages/play'
import type { PlayBinding } from './channels.model'
import { GameChannelPicker } from './games/GameChannelPicker'

const BODY = {
  color: tokens.themed.ink,
  display: 'flex',
  flexDirection: 'column',
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  gap: tokens.space[8]
} satisfies CSSProperties

const P = { margin: 0 } satisfies CSSProperties

const NOTE = { color: tokens.themed.ink75, margin: 0 } satisfies CSSProperties

const ACTIONS = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

const CODE = { ...inlineCode(), whiteSpace: 'nowrap' } satisfies CSSProperties

type PlayChannelDialogProps = {
  open: boolean
  onClose: () => void
  gameId: string
  gameName: string
  /** The bound channel, or null when none is. */
  binding: PlayBinding | null
  /** The viewer may bind: offered the bot's install link and the command to copy. */
  mayBind: boolean
}

export function PlayChannelDialog({
  open,
  onClose,
  gameId,
  gameName,
  binding,
  mayBind
}: PlayChannelDialogProps) {
  const { copied, flash } = useCopied()
  return (
    <ModalShell
      tone="campaign"
      open={open}
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={binding === null ? playCopy('connectADiscordChannel') : playCopy('discordChannel')}
      width="default"
    >
      <div style={BODY}>
        {binding === null ? (
          <p style={P}>{playCopy('noDiscordChannelIsBound', { whose: gameName })}</p>
        ) : (
          <p style={P}>
            {playCopy('rollsPostToIts', {
              whose: gameName,
              dateTime: formatDateTime(binding.boundAt)
            })}
          </p>
        )}
        <p style={P}>
          {binding === null ? playCopy('toConnectOneRun') : playCopy('toMoveItRun')}
          <code style={CODE}>{playCopy('suBind')}</code>
          {playCopy('inTheDiscordChannelYou')}{' '}
          {binding !== null && (
            <>
              <code style={CODE}>{playCopy('suUnbind')}</code>
              {playCopy('stopsPosting')}
            </>
          )}
        </p>
        {mayBind && (
          <div style={ACTIONS}>
            <Button
              href={DISCORD_INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              variant="ink"
              size="compact"
            >
              {playCopy('addTheBot')}
            </Button>
            <Button
              variant="ghost"
              size="compact"
              onClick={() => {
                void navigator.clipboard?.writeText(playCopy('suBind')).then(flash)
              }}
            >
              <CopiedIcon
                copied={copied}
                icon={<Copy aria-hidden="true" size={iconSize.compact} />}
                size="compact"
              />
              {playCopy('copySuBind')}
            </Button>
            <CopiedStatus copied={copied} />
          </div>
        )}
        {mayBind && binding === null && <p style={NOTE}>{playCopy('addTheBotFirst')}</p>}
        {mayBind && open && <GameChannelPicker gameId={gameId} />}
        <Callout>{playCopy('onlyTheGamesMediator')}</Callout>
      </div>
    </ModalShell>
  )
}
