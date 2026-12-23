import { useGamesQuery } from './roomCalls'

/** A read asked above a page's `Together`, asked again inside it, which waits for it. */
export function ReadAwaited({ read }: { read: 'games.listMine' | 'channelBindings.mine' }) {
  useGamesQuery(read, {})
  return null
}

/** The Campaigns page's two: your Games, and where each one's rolls post. */
export function CampaignsAwaited() {
  return (
    <>
      <ReadAwaited read="games.listMine" />
      <ReadAwaited read="channelBindings.mine" />
    </>
  )
}
