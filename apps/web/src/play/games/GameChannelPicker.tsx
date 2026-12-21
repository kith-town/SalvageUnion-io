/**
 * Bind a Game's channel from its page, with no command run (ADR-068 §6): the
 * servers the bot is in that the viewer is in, and their
 * text channels by category (`channelBindings.places`). The Worker binds only
 * a channel the bot still says is theirs, with its category and server, as
 * `/su bind` would. Mounted only while the channel dialog is open, since each
 * read asks Discord.
 */

import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Button, Pending, Select, tokens } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { channelPickCopy } from '../../messages/play-channel'
import { useGamesCall, useGamesQuery } from '../../replica/roomCalls'

const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

const NOTE = { color: tokens.color.ink75, margin: 0 } satisfies CSSProperties

export function GameChannelPicker({ gameId }: { gameId: string }) {
  const places = useGamesQuery('channelBindings.places', {})
  const bind = useServerAction(useGamesCall('channelBindings.bindPicked'), {
    failure: channelPickCopy('bindPickedDidNotLand'),
    toastId: 'game-channel-pick'
  })
  const [picked, setPicked] = useState('')
  if (places === undefined) return <Pending label={channelPickCopy('yourChannels')} />
  if (places.servers.length === 0) return <p style={NOTE}>{channelPickCopy('noChannelToPick')}</p>
  return (
    <>
      <p style={NOTE}>{channelPickCopy('orPickOneHere')}</p>
      <div style={ROW}>
        <Select
          chevron
          aria-label={channelPickCopy('pickAChannel')}
          value={picked}
          onChange={e => setPicked(e.target.value)}
        >
          <option value="">{channelPickCopy('pickAChannel')}</option>
          {places.servers.map(server => (
            <optgroup key={server.guildId} label={server.name}>
              {server.channels.map(c => (
                <option key={c.channelId} value={c.channelId}>
                  {c.categoryName === null ? `#${c.name}` : `${c.categoryName} · #${c.name}`}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        <Button
          variant="ink"
          size="compact"
          disabled={picked === '' || bind.pending}
          onClick={() => void bind.run({ gameId, channelId: picked })}
        >
          {channelPickCopy('bindThisChannel')}
        </Button>
      </div>
    </>
  )
}
