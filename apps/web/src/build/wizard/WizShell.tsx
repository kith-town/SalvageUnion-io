import type { SheetKind } from 'game-domain/entityKinds'
import { ChevronLeft, CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useRef, useState } from 'react'
import { ConfirmDialog, NextLabel, SplitPage } from '../../components/app'
import { Button, HeaderMenu, InlineRef, tokens } from '../../components/index'
import { widthAtLeast } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useSplitBeside } from '../../lib/useSplitBeside'
import { buildWizardCopy } from '../../messages/build-wizard'
import { setTableStripFoot } from '../../play/tableStripSlot.model'
import type { KeepAsFileActs } from './KeepAsFile'
import { KeepAsFile } from './KeepAsFile'
import { SaveSignInDialog } from './SaveSignInDialog'
import { SignedInBack } from './SignedInBack'
import { WIZ_NEXT_ID } from './SkipToNext'
import { useStepFocus } from './useStepFocus'
import { WizardGameChip } from './WizardGameChip'
import { WizFigures } from './WizBuild'
import { WizStartLines } from './WizStarts'
import { WizSteps } from './WizSteps'
import { goToAsked, WizAskedContext } from './wizAsked.model'
import { promptShows, scrollToAsked, useInView } from './wizPrompt.model'
import {
  ctaLockedStyle,
  ctaStyle,
  keepRowStyle,
  STEP_BODY,
  stepTitleCaps,
  stepTitleStyle
} from './wizShellStyles.model'
import { useWizTaught, WizTaughtContext } from './wizTaught.model'
import '../../styles/build/wizard.css'

/**
 * Sheet tone context — picks the `.su-sheet--{kind}` poster theming. The NPC
 * designer is a wizard too (hard rule R16: every wizard is WizShell).
 */
type WizKind = SheetKind | 'npc'

type WizShellProps = {
  /** Sheet tone context (`.su-sheet--{kind}`): the header and the side half. */
  kind: WizKind
  /** What is being made, the side half's name, e.g. 'New Pilot' / 'Edit Pilot'. */
  eyebrow: string
  /**
   * The Game the wizard was started for (`?game=<id>`, ADR-052 §3): its
   * relation chip, `GAME | name`, under the name.
   */
  gameId?: string | undefined
  /** The header's tabs (the NPC designer's Any NPC | Crawler crew). */
  tabs?: ReactNode
  /** The header's acts (a redesign's way back to the sheet). */
  acts?: ReactNode
  /** What each step holds so far, under its name in the side's list. */
  picks?: readonly (string | undefined)[]
  /** The build so far, in the side half (`WizBuild`). */
  build?: ReactNode
  /** Ordered step labels — also drives the primary CTA (`NextLabel`: "Next: {label}"). */
  steps: readonly string[]
  /** Index of the active step. */
  active: number
  /** The furthest step reached (a reload or a step back keeps it): a way there. */
  reached?: number
  /** When provided, completed stepper entries navigate back. */
  onStepClick?: (index: number) => void
  /** Passed steps still empty: the rail leaves them open and unticked (r8 E10). */
  unfilled?: readonly number[]
  /** Step heading — the page's h1 over the step's content, read as 'Step n of N · {title}'. */
  title: string
  /** Main pane content (detail card, pick grid, form, review). */
  children: ReactNode
  /**
   * The step's budgets, live, as `WizTracker`s: on the action bar where the
   * page is one column, in the side half beside it.
   */
  trackers?: ReactNode
  /** The whole build's budgets, the side half's; unset, the step's own. */
  budget?: ReactNode
  /**
   * Why Next is locked, in a few words beside it. Next then still takes a
   * press, which goes to what is missing.
   */
  footerNote?: string | undefined
  /**
   * The way out of the guided rules: finish the build off-rules on the
   * Free-Edit Live Sheet (ADR-021). A row of the bar's ⋯ menu at every width,
   * shown while a gate is locked; omit to hide.
   */
  onEscape?: (() => void) | undefined
  onBack?: () => void
  onCancel: () => void
  /**
   * When true (a dirty form), Cancel asks for confirmation before
   * discarding, so a mis-tap cannot destroy a multi-step build. Default false keeps pristine forms one-click.
   */
  confirmCancel?: boolean
  /** Advances to the next step, or submits on the last step. */
  onNext: () => void
  /**
   * A saved unit's redesign (`useWizardFlow`'s `existing`): every step's
   * action is the save, and Next steps on beside Back (a phone shows
   * its chevron alone).
   */
  saveNow?: (() => void) | undefined
  nextDisabled?: boolean
  /** Disables all footer actions while a submit is in flight. */
  busy?: boolean
  /** Final-step CTA label, e.g. 'Create Pilot' / 'Save Pilot'. */
  submitLabel: string
  /** Saving signed out: the sign-in ask over the kept draft (`useWizardFlow`). */
  signIn?: { open: boolean; onClose: () => void }
  /** A line under the step's title: signed out, step 1 says saving needs a sign-in. */
  tryNote?: string | undefined
  /** Back from Save's sign-in on the last step: the bar says the Save is still to press (r5 C14). */
  signedInBack?: boolean
  /** Signed out on the last step: the build kept as a file or on paper (`KeepAsFile`). */
  keepAsFile?: KeepAsFileActs | undefined
  /**
   * Said on the action bar, beside the Next: something the step offers out of
   * sight (`Or start from a Pattern`), and the element a press scrolls to.
   */
  prompt?: { text: string; targetId: string } | undefined
  /**
   * Where the thing a locked Next waits for is (the First Ability table), when
   * it is not the step's first field or choice.
   */
  noteTargetId?: string | undefined
  /** A field the step opens on instead of its heading: its one ask (the NPC's name, r6 B3). */
  focusId?: string | undefined
}

const STEP_NOTE_ID = 'wiz-step-note'

/**
 * Every builder's page, in the split view (`SplitPage`): the side half holds
 * what is being made, the steps with what each holds so far (`WizSteps`), and
 * the build filling in under them; the page is the one step, its title the
 * page's h1, and the way on at its foot. The shell is layout only: all wizard
 * state lives in the caller.
 *
 * On a phone the steps stand over the page and the build under it, and the
 * budgets a step spends are on the action bar, where the thumb is.
 */
export function WizShell({
  kind,
  eyebrow,
  gameId,
  tabs,
  acts,
  picks,
  build,
  steps,
  active,
  reached = active,
  onStepClick,
  unfilled,
  title,
  children,
  trackers,
  budget = trackers,
  footerNote,
  onEscape,
  onBack,
  onCancel,
  onNext,
  saveNow,
  nextDisabled = false,
  busy = false,
  submitLabel,
  confirmCancel = false,
  signIn,
  tryNote,
  signedInBack = false,
  keepAsFile,
  prompt,
  noteTargetId,
  focusId
}: WizShellProps) {
  const wide = useMediaQuery(widthAtLeast('sm'), true)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const headingRef = useStepFocus(active, focusId)
  const beside = useSplitBeside()
  const isLast = active >= steps.length - 1
  // A redesign saves from any step; its Next is a ghost beside Back.
  const savesHere = saveNow !== undefined && !isLast
  // From sm the Next names its step ("Next: Systems & modules"); a phone draws
  // "Next" and reads the rest.
  const ctaLabel =
    isLast || savesHere ? (
      submitLabel
    ) : (
      <NextLabel to={steps[active + 1]} size="full" said placeClassName="su-wiz-pill-place" />
    )
  // One name whatever the width draws of it.
  const nextName = `${buildWizardCopy('next')}: ${steps[active + 1] ?? ''}`
  const askCancel = () => (confirmCancel ? setConfirmingCancel(true) : onCancel())
  // The prompt: gone once pressed, and while its target is on screen.
  const promptKey = `${active}:${prompt?.text ?? ''}`
  const [used, setUsed] = useState<string | null>(null)
  const inView = useInView(prompt?.targetId)
  const offers = prompt !== undefined && promptShows({ key: promptKey, used, inView })
  // A Next that can say why it is locked keeps its place in the tab order, and
  // a press goes to what is missing; with nothing to say it is off.
  const locked = nextDisabled && footerNote !== undefined && !busy
  const askKey = `${active}:${footerNote}`
  const [askedFor, setAskedFor] = useState<string | null>(null)
  const asked = locked && askedFor === askKey
  const bodyRef = useRef<HTMLDivElement>(null)
  const goOn = () => {
    if (!locked) return savesHere ? saveNow() : onNext()
    setAskedFor(askKey)
    goToAsked(bodyRef.current, noteTargetId)
  }

  // The way on: ghost Back and Cancel, and the one rust Next at the far end.
  const actionPill = (
    <div className={cn('su-wiz-pill', savesHere && 'su-wiz-pill--saves')}>
      {/* Back and Cancel take the CTA's Full Size: one Size per line (§4.7).
          On a phone Cancel is the ⋯ menu's row. */}
      <div className="su-wiz-pill-nav">
        {onBack && (
          <Button
            variant="ghost"
            size="full"
            className="su-wiz-pill-back"
            onClick={onBack}
            disabled={busy}
          >
            <ChevronLeft
              className="su-wiz-pill-back__mark"
              aria-hidden="true"
              size={tokens.iconSize.full}
            />
            <span className="su-wiz-pill-back__word">{buildWizardCopy('back')}</span>
          </Button>
        )}
        {savesHere && (
          <Button
            variant="ghost"
            size="full"
            className="su-wiz-pill-step"
            aria-label={nextName}
            onClick={onNext}
            disabled={nextDisabled || busy}
          >
            {/* A phone shows its chevron and reads its name (`wizard.css`). */}
            <NextLabel to={steps[active + 1]} size="full" said wordClassName="su-wiz-pill-place" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="full"
          className="su-wiz-pill-cancel"
          onClick={askCancel}
          disabled={busy}
        >
          {buildWizardCopy('cancel')}
        </Button>
        {/* On a phone (hard rule R44: nothing scrolls sideways) Back stays on
            the bar and Cancel and the escape are the ⋯ menu's rows. From sm
            the menu shows only while it holds the escape. */}
        <span className={cn('su-wiz-pill-more', onEscape && 'su-wiz-pill-more--escape')}>
          <HeaderMenu
            variant="overflow"
            size="full"
            trigger={null}
            label={buildWizardCopy('moreActions')}
            disabled={busy}
            sections={[
              onEscape
                ? [{ id: 'escape', label: buildWizardCopy('offRulesRow'), onSelect: onEscape }]
                : [],
              // From sm Cancel is a button of its own, beside this menu.
              wide ? [] : [{ id: 'cancel', label: buildWizardCopy('cancel'), onSelect: askCancel }]
            ]}
          />
        </span>
        <ConfirmDialog
          open={confirmingCancel}
          onOpenChange={setConfirmingCancel}
          title={buildWizardCopy('discardThisDraft')}
          tone="danger"
          body={buildWizardCopy('yourUnsavedChangesWillBe')}
          confirmLabel={buildWizardCopy('discard')}
          cancelLabel={buildWizardCopy('keepEditing')}
          onConfirm={onCancel}
        />
      </div>
      {/* What the step still asks for, said once and beside the Next it
          locks; on a phone it takes the budgets' place. */}
      <div className="su-wiz-pill-slot">
        {trackers && !beside && (
          <div className="su-wiz-pill-start" data-behind={footerNote ? '' : undefined}>
            {trackers}
          </div>
        )}
        <div className="su-wiz-pill-says">
          <p
            id={STEP_NOTE_ID}
            role="status"
            className="su-wiz-pill-note"
            data-asked={asked || undefined}
          >
            {asked && <CircleAlert aria-hidden="true" size={tokens.iconSize.compact} />}
            {footerNote}
          </p>
          {offers && (
            <InlineRef
              className="su-wiz-pill-prompt"
              onOpen={() => {
                const target = document.getElementById(prompt.targetId)
                if (target) scrollToAsked(target)
                setUsed(promptKey)
              }}
            >
              {prompt.text}
            </InlineRef>
          )}
        </div>
      </div>
      <Button
        variant="primary"
        size="full"
        id={WIZ_NEXT_ID}
        className="su-wiz-pill-cta"
        aria-label={busy || isLast || savesHere ? undefined : nextName}
        style={nextDisabled && !busy ? ctaLockedStyle : ctaStyle}
        onClick={goOn}
        disabled={busy || (nextDisabled && !locked)}
        aria-disabled={locked || undefined}
        aria-describedby={locked ? STEP_NOTE_ID : undefined}
      >
        {busy ? buildWizardCopy('saving') : ctaLabel}
      </Button>
    </div>
  )

  // After a first finished build the long rule boxes fold to a line (r7 F10).
  const taught = useWizTaught()

  return (
    <SplitPage
      tone={kind === 'npc' ? 'adversary' : kind}
      name={eyebrow}
      title={
        <>
          {eyebrow}
          {/* A phone's count, on the name's line; the h1 reads it to a screen reader. */}
          <span aria-hidden="true" className="su-wiz-count">
            {buildWizardCopy('stepOf', { value: active + 1, count: steps.length })}
          </span>
        </>
      }
      // The step's title is the page's h1.
      as="p"
      className={`su-wiz-shell su-sheet--${kind}`}
      sideLabel={buildWizardCopy('yourBuild')}
      tabs={tabs}
      acts={acts}
      facts={
        <>
          {gameId !== undefined && <WizardGameChip gameId={gameId} />}
          <WizSteps
            steps={steps}
            active={active}
            reached={reached}
            onStepClick={onStepClick && !busy ? onStepClick : undefined}
            unfilled={unfilled}
            picks={picks}
          />
        </>
      }
      side={
        (build || budget) && (
          <>
            {build}
            {beside && budget && (
              <WizFigures label={buildWizardCopy('budget')}>{budget}</WizFigures>
            )}
          </>
        )
      }
    >
      {boxes => (
        <div className="su-wiz-main">
          <article className="su-wiz-step-frame">
            <h1 ref={headingRef} tabIndex={-1} className={stepTitleCaps} style={stepTitleStyle}>
              <span className="su-sr-only">
                {buildWizardCopy('stepOf', { value: active + 1, count: steps.length })} ·{' '}
              </span>
              {title}
            </h1>
            <WizStartLines active={active} tryNote={tryNote} redesign={saveNow !== undefined} />
            <div className={STEP_BODY} ref={bodyRef}>
              {/* Before the build, so it is seen with Create and before
                  the sign-in ask (r3 E2). Chrome: paper leaves it out. */}
              {keepAsFile && (
                <div data-print="hide" style={keepRowStyle}>
                  <KeepAsFile {...keepAsFile} />
                </div>
              )}
              <WizTaughtContext.Provider value={taught}>
                <WizAskedContext.Provider value={asked ? footerNote : undefined}>
                  {children}
                </WizAskedContext.Provider>
              </WizTaughtContext.Provider>
            </div>
          </article>
          {boxes && <div className="su-wiz-under">{boxes}</div>}

          {/* The way on, pinned to the foot of the screen while the step runs
              past it, so Back and Next stay in reach. */}
          <footer className="su-wiz-footer" data-print="hide">
            {/* The table's strip stands on this bar, over the step (`TableNotices`). */}
            <div className="su-wiz-footer__strip" ref={setTableStripFoot} />
            {signedInBack && isLast && <SignedInBack submitLabel={submitLabel} />}
            {actionPill}
          </footer>
          {signIn && (
            <SaveSignInDialog open={signIn.open} onClose={signIn.onClose} keep={keepAsFile} />
          )}
        </div>
      )}
    </SplitPage>
  )
}
