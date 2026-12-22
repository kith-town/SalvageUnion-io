import { KITH_SITE } from 'kithtown/kith/core'
import { InlineRef, Text } from '../components/index'
import { playGamesCopy } from '../messages/play-games'
import { useGamesQuery } from '../replica/roomCalls'

/**
 * Says how many Games you mediate are hidden with their Kith.town campaign,
 * and where signing in brings them back (`worker/shared/kithAway.ts`, kith.md
 * §9). Nothing while there are none, or none are known.
 */
export function AwayGames() {
  const mine = useGamesQuery('games.memberships', {}) ?? []
  const count = mine.filter(game => game.hidden && game.mediator).length
  if (count === 0) return null
  return (
    <Text variant="hint" role="status">
      {count === 1 ? playGamesCopy('gameAway') : playGamesCopy('gamesAway', { count })}{' '}
      <InlineRef href={`${KITH_SITE}/sign-in/`}>{playGamesCopy('signInToKith')}</InlineRef>
    </Text>
  )
}
