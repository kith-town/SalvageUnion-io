import { createFileRoute } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import { CrewPatterns } from '../../build/mech/Pattern/CrewPatterns'
import { SignedOutPatterns } from '../../build/mech/Pattern/SignedOutPatterns'
import { Shelves } from '../../build/shelves/Shelves'
import { ShelvesPart } from '../../build/shelves/shelvesPart.model'
import { SplitPage } from '../../components/app'
import { areaTitle } from '../../lib/pageTitle'
import { mechsCopy } from '../../messages/routes-mechs'
import { useSync } from '../../replica/syncContext'

export const Route = createFileRoute('/patterns/')({
  head: () => ({ meta: [{ title: areaTitle(PRODUCT.build, mechsCopy('mechPatterns')) }] }),
  component: MechPatternsPage
})

function MechPatternsPage() {
  const { status } = useSync()
  return (
    <SplitPage
      tone="mech"
      name={mechsCopy('mechPatterns')}
      sideLabel={mechsCopy('mechPatterns')}
      facts={<p className="su-split-page__lede">{mechsCopy('aPatternKeepsAChassis')}</p>}
    >
      {status === 'signedOut' ? (
        // Nowhere to keep one signed out: the sign-in, and the book's own (r3 E3).
        <SignedOutPatterns />
      ) : (
        <>
          {/* The Training Bay's own Patterns shelf: its rows, menu and "+ From a Mech". */}
          <ShelvesPart.Provider value="patterns">
            <Shelves />
          </ShelvesPart.Provider>
          <CrewPatterns />
        </>
      )}
    </SplitPage>
  )
}
