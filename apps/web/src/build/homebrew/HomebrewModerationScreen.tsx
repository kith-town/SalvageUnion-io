import { SplitPage } from '../../components/app'
import { Text } from '../../components/index'
import { useHomebrewModeration } from '../../lib/sharing/reads'
import { buildHomebrewCopy } from '../../messages/build-homebrew'
import { HomebrewModeration } from './HomebrewModeration'

export function HomebrewModerationScreen() {
  const queue = useHomebrewModeration()
  return (
    <SplitPage
      tone="mech"
      userMade
      name={buildHomebrewCopy('moderationTitle')}
      sideLabel={buildHomebrewCopy('moderationTitle')}
      facts={<p className="su-split-page__lede">{buildHomebrewCopy('moderationLede')}</p>}
    >
      {queue === null && <Text>{buildHomebrewCopy('adminsOnly')}</Text>}
      {queue && <HomebrewModeration queue={queue} />}
    </SplitPage>
  )
}
