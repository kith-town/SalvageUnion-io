/**
 * PatternStart — `/mechs/new?mode=pattern`: the New Mech page with only its
 * patterns (r5 D5, r6 F2), reached from the wizard's "From a pattern" link: the
 * book's, opening on the starting-level chassis, then your saved ones, each
 * with its Build With This. Signed out it says up front that building from a
 * pattern needs a sign-in. The way back is the guided build, the link in the
 * side half. Its own chunk, so a guided build does not download the lists.
 */

import { SplitPage } from '../../components/app'
import { InlineRef, Slab, Text } from '../../components/index'
import { buildWizardCopy } from '../../messages/build-wizard'
import { useSync } from '../../replica/syncContext'
import { BookPatternBuild } from '../mech/Pattern/BookPatternBuild'
import { PatternList } from '../mech/Pattern/PatternList'
import { WizardGameChip } from './WizardGameChip'
import { WizChoice } from './WizChoice'
import '../../styles/build/wizard.css'

export function PatternStart({
  onBuilt,
  onGuided,
  gameId,
  book,
  forLine
}: {
  /** Who the mech is for ("For Nia Vale: …"). */
  forLine?: string | undefined
  onBuilt: (id: string) => void
  /** Back to the guided build. */
  onGuided: () => void
  gameId?: string | undefined
  book?: { chassis?: string | undefined; pattern?: string | undefined } | undefined
}) {
  const signedOut = useSync().status === 'signedOut'
  const label = buildWizardCopy('new', { label: 'Mech' })
  return (
    <SplitPage
      tone="mech"
      name={label}
      sideLabel={buildWizardCopy('fromAPattern')}
      facts={
        <>
          {gameId !== undefined && <WizardGameChip gameId={gameId} />}
          {forLine !== undefined && <p className="su-split-page__lede">{forLine}</p>}
          <p className="su-split-page__lede">
            <InlineRef onOpen={onGuided}>{buildWizardCopy('orBuildItGuided')}</InlineRef>
          </p>
        </>
      }
    >
      <WizChoice title={buildWizardCopy('fromAPattern')}>
        {signedOut && <Text variant="note">{buildWizardCopy('patternNeedsSignIn')}</Text>}
        <BookPatternBuild
          chassis={book?.chassis}
          pattern={book?.pattern}
          onBuilt={onBuilt}
          gameId={gameId}
        />
        {/* A section head is the one Slab (R53). */}
        <Slab as="h3" label={buildWizardCopy('yourPatterns')} />
        <PatternList onInstantiated={onBuilt} gameId={gameId} />
      </WizChoice>
    </SplitPage>
  )
}
