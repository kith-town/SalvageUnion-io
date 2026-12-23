/**
 * Bind a Game's channel from its page or from Play, with no command run
 * (ADR-068 §6): the servers the bot is in that the viewer is in, and their
 * text channels by category (`channelBindings.places`). The Worker binds only
 * a channel the bot still says is theirs, with its category and server, as
 * `/su bind` would. Each read asks Discord about every server, and Discord
 * limits how often: so it is asked once when the channel dialog opens, and
 * again only on a press, never as the Game changes (`useGamesQuery`).
 */

import type { CSSProperties } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { Button, Pending, Select, tokens } from '../../components/index'
import { failureMessage, useServerAction } from '../../lib/connection/useServerAction'
import { channelPickCopy } from '../../messages/play-channel'
import type { GameCallResult } from '../../replica/roomCalls'
import { RoomUnreachable, roomCall, useGamesCall } from '../../replica/roomCalls'

const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

const NOTE = { color: tokens.themed.ink75, margin: 0 } satisfies CSSProperties

type Places = GameCallResult<'channelBindings.places'>

export function GameChannelPicker({ gameId }: { gameId: string }) {
  const [places, setPlaces] = useState<Places | 'asking' | { failed: string }>('asking')
  const ask = useCallback(() => {
    setPlaces('asking')
    void roomCall('channelBindings.places', {}).then(setPlaces, (error: unknown) =>
      setPlaces({
        // The player's own connection is no defect to report.
        failed:
          error instanceof RoomUnreachable
            ? channelPickCopy('channelsDidNotLoad')
            : failureMessage(error, channelPickCopy('channelsDidNotLoad'))
      })
    )
  }, [])
  useEffect(ask, [ask])
  const bind = useServerAction(useGamesCall('channelBindings.bindPicked'), {
    failure: channelPickCopy('bindPickedDidNotLand'),
    toastId: 'game-channel-pick'
  })
  const [picked, setPicked] = useState('')
  const lookAgain = (
    <Button variant="ghost" size="compact" onClick={ask}>
      {channelPickCopy('lookAgain')}
    </Button>
  )
  if (places === 'asking') return <Pending label={channelPickCopy('yourChannels')} />
  if ('failed' in places || places.servers.length === 0) {
    return (
      <div style={ROW}>
        <p style={NOTE}>
          {'failed' in places
            ? places.failed
            : channelPickCopy(places.unanswered ? 'discordDidNotAnswer' : 'noChannelToPick')}
        </p>
        {lookAgain}
      </div>
    )
  }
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
        {lookAgain}
      </div>
      {places.unanswered && <p style={NOTE}>{channelPickCopy('someServersMissing')}</p>}
    </>
  )
}
