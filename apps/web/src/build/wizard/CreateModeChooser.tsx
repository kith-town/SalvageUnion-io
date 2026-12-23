/**
 * CreateModeChooser — the "which door?" screen every /new opens on.
 *
 * Ways side by side on the page (`WizChoice`): GUIDED (primary, the step
 * wizard) and BLANK (the escape hatch: an empty sheet, no steps, no limits). A mech's FROM A PATTERN follows them (r5 D5, over r4 E23): the book's
 * patterns, opening on the starting-level chassis, then your saved ones, each
 * with its Build With This. Signed out it says up front that building from a
 * pattern needs a sign-in, before any press runs into it.
 * A mech built for a pilot (`?pilot=`) says so in the side half.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import { SplitPage } from '../../components/app'
import { Button, Slab, Text } from '../../components/index'
import { clearWizardDraft, readWizardDraft, wizardDraftKey } from '../../lib/wizard/wizardDraft'
import { useSync } from '../../replica/syncContext'
import { BookPatternBuild } from '../mech/Pattern/BookPatternBuild'
import { PatternList } from '../mech/Pattern/PatternList'
import { WizardGameChip } from './WizardGameChip'
import { WizChoice } from './WizChoice'
import '../../styles/build/wizard.css'
import { buildWizardCopy } from '../../messages/build-wizard'

type CreateModeChooserProps = {
  kind: SheetKind
  /** Chosen the Guided door — navigate to ?mode=guided. */
  onGuided: () => void
  /** Chosen the Blank door — navigate to ?mode=blank. */
  onBlank: () => void
  /** A mech built From a pattern: its id. */
  onBuilt: (id: string) => void
  /** A mech built for a pilot: that pilot's name. */
  forPilot?: string | undefined
  /** A pilot made for a mech: that mech's name. */
  forMech?: string | undefined
  /** A crawler made from a pilot's or mech's "+ Create": the line saying who is assigned to it. */
  forCrew?: string | undefined
  /** The Game the build was started for (`?game=<id>`): its chip on the band. */
  gameId?: string | undefined
  /** A Reference pattern page's Build With This: the book pattern to open on, as slugs. */
  book?: { chassis?: string | undefined; pattern?: string | undefined } | undefined
}

const KIND_LABEL: Record<SheetKind, string> = {
  pilot: 'Pilot',
  mech: 'Mech',
  crawler: 'Crawler'
}

/**
 * FROM A PATTERN: the book's patterns, opening on the starting-level chassis,
 * then your saved ones, each with its Build With This. The chooser's third
 * door, and the whole of `PatternStart` (r6 F2).
 */
export function PatternDoor({
  book,
  onBuilt,
  gameId
}: Pick<CreateModeChooserProps, 'book' | 'onBuilt' | 'gameId'>) {
  const signedOut = useSync().status === 'signedOut'
  return (
    <WizChoice title={buildWizardCopy('fromAPattern')} body={buildWizardCopy('aPatternIsYourPlan')}>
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
  )
}

/** Guided-door copy + Core Book citation per kind. */
const GUIDED_COPY: Record<SheetKind, { body: string; cite: string }> = {
  pilot: {
    body: buildWizardCopy('stepThroughThePilotBay'),
    cite: buildWizardCopy('citePilotBay')
  },
  mech: {
    body: buildWizardCopy('stepThroughTheMechBay'),
    cite: buildWizardCopy('citeMechBay')
  },
  crawler: {
    body: buildWizardCopy('stepThroughCrawlerCreationOne'),
    cite: buildWizardCopy('citeUnionCrawlers')
  }
}

export function CreateModeChooser({
  kind,
  onGuided,
  onBlank,
  onBuilt,
  gameId,
  forPilot,
  forMech,
  forCrew,
  book
}: CreateModeChooserProps) {
  const label = KIND_LABEL[kind]
  const guided = GUIDED_COPY[kind]
  // Read as the chooser draws: the draft is the browser's.
  const hasDraft = readWizardDraft(wizardDraftKey(kind)) !== null
  const lines = [
    forPilot === undefined ? undefined : buildWizardCopy('forPilot', { name: forPilot }),
    forMech === undefined ? undefined : buildWizardCopy('forMech', { name: forMech }),
    forCrew
  ].filter(line => line !== undefined)

  return (
    <SplitPage
      tone={kind}
      name={buildWizardCopy('new', { label })}
      sideLabel={buildWizardCopy('newChooseHowToCreate', { lowerCase: label.toLowerCase() })}
      facts={
        (gameId !== undefined || lines.length > 0) && (
          <>
            {gameId !== undefined && <WizardGameChip gameId={gameId} />}
            {lines.map(line => (
              <p key={line} className="su-split-page__lede">
                {line}
              </p>
            ))}
          </>
        )
      }
    >
      <div className="su-wiz-choices">
        <WizChoice
          title={buildWizardCopy('guided')}
          body={guided.body}
          cite={guided.cite}
          acts={
            // A draft left mid-build is said here: resume it, or start again.
            <>
              <Button variant="primary" onClick={onGuided}>
                {hasDraft ? buildWizardCopy('resumeYourDraft') : buildWizardCopy('startGuided')}
              </Button>
              {hasDraft && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    clearWizardDraft(wizardDraftKey(kind))
                    onGuided()
                  }}
                >
                  {buildWizardCopy('startOver')}
                </Button>
              )}
            </>
          }
        />
        <WizChoice
          title={buildWizardCopy('blank2')}
          body={buildWizardCopy('anEmptySheetNoSteps2')}
          cite={buildWizardCopy('forVeteransImportsAndHomebrew')}
          acts={
            <Button variant="ghost" onClick={onBlank}>
              {buildWizardCopy('startBlank')}
            </Button>
          }
        />
      </div>
      {kind === 'mech' && <PatternDoor book={book} onBuilt={onBuilt} gameId={gameId} />}
    </SplitPage>
  )
}
