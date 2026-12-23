/**
 * PatternStart — `/mechs/new?mode=pattern`: the New Mech page with only its
 * patterns (`PatternDoor`), reached from the wizard's "From a pattern" link
 * now that no chooser stands before the wizard (r6 F2). The way back is the
 * guided build, the link in the side half.
 */

import { SplitPage } from '../../components/app'
import { InlineRef } from '../../components/index'
import { buildWizardCopy } from '../../messages/build-wizard'
import { PatternDoor } from './CreateModeChooser'
import { WizardGameChip } from './WizardGameChip'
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
      <PatternDoor book={book} onBuilt={onBuilt} gameId={gameId} />
    </SplitPage>
  )
}
