/**
 * LiveSheet — the shared sheet shell (R11: one Live Sheet grammar).
 * One shell for them all, "so the screens cannot drift apart".
 *
 * The page starts with the chapter band: there is no back link and no bar
 * above it at rest. The sheet's controls — Edit, "Make a copy", Share,
 * "⋯" — sit in the band's top-right corner.
 *
 * A sheet is split, as the book prints its own: the band's
 * colour runs on down a side half that stays in view, with the name, who the
 * unit is and everything marked on it (the strip) in pale boxes; the tabs stand
 * in the header over the page beside it, the Pilot | Mech switch at the line's
 * far end. On a phone the halves stack, the tabs between them. A sheet of one
 * page (a built NPC's, an encounter's, a companion's) has no tabs. Paper is not
 * split: the strip under the band, the type stamp right of the name.
 *
 * Condense: the top bar is sticky and takes no room at rest; when the hero
 * scrolls out of view (an IntersectionObserver threshold, not a scroll
 * interpolation) the bar fades in the entity name stamp + kind pill + live
 * MiniStat strip via a CSS transition, so the anchored bar keeps name +
 * at-a-glance readouts in view once the poster scrolls away. While hidden
 * this block is aria-hidden and pointer-events:none: strip, fade and aria
 * gating, all three.
 *
 * Stats are store-backed: the caller derives `strip` values from the same entity
 * record its hero trackers edit, so hero and strip stay in lockstep by
 * construction.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { CSSProperties, ReactNode } from 'react'
import { createElement, Fragment, useContext, useRef, useState } from 'react'
import { StatMeanings, StripPhone, StripSlot, StripWho, sideNameSize } from '../../components/app'
import type { EntitySurfaceValue } from '../../components/index'
import {
  ChapterBand,
  cn,
  EntitySurfaceProvider,
  KindLabel,
  LinkedUnits,
  Text,
  tokens
} from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { BandStamp, PatternStamp } from './bandStamps.model'
import { InsetSheet } from './InsetSheet'
import {
  BAR_END,
  BAR_HIDDEN,
  BAR_SHOWN,
  STRIP_HIDDEN,
  STRIP_SHOWN
} from './liveSheetBarStyles.model'
import { usePrinting } from './printing.model'
import { RailActs } from './RailActs'
import { SheetBannerContext } from './readOnlyBanner.model'
import { SaveSign } from './SaveSign'
import { SheetBarStrip } from './SheetBarStrip'
import { SheetPages } from './SheetPages'
import type { SheetRename } from './SheetTitle'
import { SheetTitle } from './SheetTitle'
import type { SheetHost, SheetUnitOut } from './SheetWho'
import { SheetBandStamps, SheetLine, SheetMarks, SheetWho } from './SheetWho'
import { nicknamed, sheetDress } from './sheetDress.model'
import { useSheetInset } from './sheetInset.model'
import type { LinkedSheetTab, SheetTab } from './sheetTab.model'
import {
  SHEET_TABS,
  SheetLogContext,
  SheetTabContext,
  SheetTabGoContext,
  useSayShownTab,
  useSheetTabFromAddress
} from './sheetTab.model'
import type { SheetBand } from './sheetViewProps.model'
import { UnitSwitch } from './UnitSwitch'
import { useCompact, useKitSheet } from './useKitSheet'
import { usePhone } from './usePhone'
import { useRailSlot } from './useRailSlot'

/** No links out to the Reference in a sheet's body (the surface's `referenceLinks`, E13). */
const NO_REFERENCE_LINK: Partial<EntitySurfaceValue> = { referenceLinks: false }

/** The sheets that share this shell (hard rule R11): a unit's, a companion's, a built NPC's and an encounter's. */
type SheetVariant = SheetKind | 'companion' | 'npc' | 'encounter'

/** Each sheet's kind, for its h1's screen-reader text (never a stamp, EDL E9). */
const KIND_LABEL: Record<SheetVariant, string> = {
  pilot: buildSheetCopy('kindPilotLabel'),
  mech: buildSheetCopy('kindMechLabel'),
  crawler: buildSheetCopy('kindCrawlerLabel'),
  companion: buildSheetCopy('kindCompanionLabel'),
  npc: buildSheetCopy('kindNpcLabel'),
  encounter: buildSheetCopy('kindEncounterLabel')
}

/** The chapter band each sheet wears: its own tone, the adversary brown for an NPC and an encounter. */
const BAND_TONE = {
  pilot: 'pilot',
  mech: 'mech',
  crawler: 'crawler',
  companion: 'mech',
  npc: 'adversary',
  encounter: 'adversary'
} as const satisfies Record<SheetVariant, string>

export type LiveSheetSegment = {
  key: SheetKind
  label: string
  /** The unit's own name: its Mini in the condensed bar. */
  name: string
  id?: string | undefined
  href: string
  /** The segment matching the sheet being viewed — rust fill, no nav. */
  active: boolean
}

/** A linked unit's whole sheet, on a tab of its pilot's. */
export type LinkedSheet = { tab: LinkedSheetTab; label: string; sheet: () => ReactNode }

const NO_LINKED: readonly LinkedSheet[] = []

export type LiveSheetStripItem = {
  /** Stable key (e.g. 'cargo'). */
  key: string
  label: string
  value: number
  max?: number
  /**
   * When false, this MiniStat hides below the sm breakpoint so the condensed
   * bar keeps only the priority readouts (Heat + SP
   * first; EP/Hold fold on phones). Defaults to true (always shown).
   */
  mobilePriority?: boolean
}

type LiveSheetProps = {
  variant: SheetVariant
  name: string
  /** A pilot's real name after the callsign, plain words on the title's baseline. */
  nameAside?: string
  /** In Edit, the name is written on the band (`SheetTitle`). */
  rename?: SheetRename | undefined
  /** Condensed-bar MiniStat readouts (values live, from the entity record). */
  strip?: LiveSheetStripItem[]
  /**
   * The units wired to this one and this one itself. The band switches between
   * its pilot and its mech, at every width; the condensed bar links each.
   * Provided by the caller for wired compositions; omit to hide.
   */
  segments?: LiveSheetSegment[]
  /**
   * The sheet body. Workshop-Manual sheets fold their identity band into the
   * body's first region, so identity + vitals stay in one component with their
   * handlers — the shell has no separate hero slot.
   */
  renderBody: () => ReactNode
  /** The sheet's own actions (Share, "⋯"), after the band's controls. */
  actions?: ReactNode
  /** The chapter band's controls (Read | Edit, "Make a copy"), in its corner. */
  band?: SheetBand
  /**
   * What it is built as: a pilot's class, a mech's chassis, a crawler's type —
   * a `CLASS | Engineer` chip that opens and Peeks the entity it names, always
   * (ADR-066: a mech names its chassis even when its name is the chassis's).
   */
  kindDetail?: BandStamp
  /**
   * In Edit, the act that changes what the stamp names (r4 E17: a mech's
   * Change Chassis is where its chassis is named): on the rail, or after its
   * stamp where there is none.
   */
  kindAction?: ReactNode
  /** A mech's pattern (`PATTERN | Nimble Hauler`), linked to its page. */
  fromPattern?: PatternStamp | undefined
  /**
   * The body's first line, over its regions: a mech's drift from its pattern,
   * with what to do about it (r6 E2), in Read and Edit alike.
   */
  lead?: ReactNode
  /**
   * Where it came from, when not a blank build (R49): the
   * Starter Set (`seedRef`) is a STARTER SET chip, a saved pattern
   * (`sourcePattern`) the HOMEBREW stamp.
   */
  source?: 'starter' | 'homebrew' | undefined
  /**
   * The unit's rank chip (chips-and-actions C2: mark · rank · … · relation):
   * a crawler's `TL | 1`, ahead of what it is built as. The caller draws it,
   * with its stepper in Edit, so the band holds the one TL.
   */
  rank?: ReactNode
  /**
   * The unit is out (hard rule R11's one unit-out treatment): a pilot killed
   * in action, a destroyed mech, an NPC down. Its stamp rides the band right
   * of the name with what it is built as, and its consequence is the body's
   * first line; the sheet stays readable and writable, so a bookkeeping slip
   * can be undone.
   */
  out?: SheetUnitOut
  /**
   * A player-made thing that could pass for the book (a built NPC; ruleset
   * §3.9): the hatched band, its HOMEBREW stamp, and "Made by [maker]".
   */
  userMade?: { madeBy: string }
  /**
   * The name is a mech's pattern name, which the book prints in quotes: the
   * band's title and the condensed bar read “Mazona”. The PATTERN chip is the
   * `fromPattern` relation's alone: with no pattern to name there is no chip.
   */
  quoted?: boolean
  /** Its pages, of `SHEET_TABS`, each drawn by its body; one alone shows no tabs. */
  pages: readonly SheetTab[]
  /** Its own colour, over its kind's: a drone's Tech Level. */
  paint?: string
  /** A companion's host, first in what it is. */
  host?: SheetHost
  /** A pilot's: the tabs that show their mech, crawler and companions, after the Sheet's. */
  linkedSheets?: readonly LinkedSheet[] | undefined
  /** The Party page, for a unit in a Game: its tab shows only where there is one. */
  party?: ReactNode
}

/** The name in one column, over the line that says who it is. */
const PHONE_NAME = 'var(--su-phone-name)'

const BODY_FRAME = { position: 'relative' } satisfies CSSProperties

/** The unit-out line sits over the body, a block's gap above its first region. */
const OUT_NOTE = {
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  margin: `0 0 ${tokens.space[16]}`
} satisfies CSSProperties

export function LiveSheet({
  variant,
  name,
  nameAside,
  rename,
  strip = [],
  segments,
  renderBody,
  actions,
  band,
  kindDetail: stamp,
  kindAction,
  fromPattern,
  lead,
  source,
  rank,
  out,
  userMade,
  quoted = false,
  pages,
  paint,
  host,
  linkedSheets = NO_LINKED,
  party
}: LiveSheetProps) {
  // The shared sheet layout (kithtown's st-sheet): the band, the strip as its
  // stats row (drawn there by `Strip`, a portal), the sticky bar and the body.
  useKitSheet()
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const [stats, setStats] = useState<HTMLElement | null>(null)
  // The one sticky bar, at every width: the name and the vitals in brief.
  const condensed = useCompact(sheet)
  // Its tabs, and Party in a Game; Log only where the viewer may write (`Sheet` gives it).
  const log = useContext(SheetLogContext)
  const { tab: asked, path } = useSheetTabFromAddress()
  const own = SHEET_TABS.filter(
    tab =>
      pages.includes(tab) &&
      (tab !== 'log' || log !== null) &&
      (tab !== 'party' || party !== undefined)
  )
  const tabs: SheetTab[] = own.flatMap(tab =>
    tab === 'sheet' ? [tab, ...linkedSheets.map(each => each.tab)] : [tab]
  )
  const labels = new Map<SheetTab, string>(linkedSheets.map(each => [each.tab, each.label]))
  const inset = useSheetInset()
  const printing = usePrinting()
  // Paper is one page, its strip across the top under the name.
  const split = !printing
  // One column: the name and a line under it, the tabs, one row of counters, then the page.
  const phone = usePhone()
  const tabbed = split && tabs.length > 1
  // With a rail, Edit's own chips stand there, so pressing Edit moves nothing on the band.
  const editInRail = useRailSlot() !== null
  // Each of its pages is an address.
  const tab: SheetTab = split && tabs.includes(asked) ? asked : 'sheet'
  useSayShownTab(tab)
  const section = useRef<HTMLDivElement>(null)
  const tabNav = { tabs, linked: labels, here: tab, path }
  const pair = (segments ?? []).filter(segment => segment.key !== 'crawler')
  // Paper is always the Sheet page, whichever page Print was pressed on.
  const shown: SheetTab = printing ? 'sheet' : tab
  const linkedSheet = linkedSheets.find(each => each.tab === shown)

  // A name the player already typed in quotes is not quoted twice.
  const bare = name.replace(/^["“”']+|["“”']+$/g, '')
  const title = quoted ? `“${bare === '' ? name : bare}”` : name
  const nameSize = phone ? PHONE_NAME : split ? sideNameSize(title) : undefined
  // In one column a crawler's nickname goes on the line under its name.
  const nicked = phone && !rename && variant === 'crawler' ? nicknamed(title) : null
  const game = band?.game
  const banner = useContext(SheetBannerContext)

  const unitSwitch = pair.length > 1 && <UnitSwitch pair={pair} />
  // Who the unit is: at the head of the side half beside its art, or stamped on the band.
  const about = {
    stamp,
    host,
    fromPattern,
    game,
    source,
    out,
    rank,
    kindAction,
    userMade,
    inRail: editInRail
  }
  const dress = sheetDress(paint, userMade !== undefined)
  const acts = (band?.actions || actions) && (
    // The acts ride the area rail.
    <RailActs>
      {/* Quiet unless one of the sheet's own saves is slow (K18). */}
      {actions && <SaveSign />}
      {editInRail && (rank || kindAction) && (
        <span className="su-rail-acts__edit">
          {rank}
          {kindAction}
        </span>
      )}
      {band?.actions}
      {actions}
    </RailActs>
  )
  const doorNote = band?.doorNote && <Text variant="note">{band.doorNote}</Text>

  if (inset !== null) {
    return (
      <InsetSheet
        variant={variant}
        kind={KIND_LABEL[variant]}
        name={name}
        title={title}
        rename={rename}
        dress={{ ...dress, background: undefined }}
        actions={actions}
        page={band?.page}
        edit={inset.hostEdits ? undefined : band?.edit}
        line={phone && <SheetLine {...about} />}
        who={
          phone ? <SheetMarks {...about} inRail={false} /> : <SheetWho {...about} inRail={false} />
        }
        lead={
          <>
            {out && (
              <p role="status" style={OUT_NOTE}>
                {out.note}
              </p>
            )}
            {lead}
          </>
        }
        renderBody={renderBody}
      />
    )
  }

  return (
    // The page's one `<main>` landmark, on every surface that draws a sheet
    // (the live, public and Starter Set sheets): none of their routes wraps
    // one, and `Sheet`'s not-found state is itself a `<main>`, so the landmark
    // belongs here rather than around `Sheet`.
    <main
      className={cn(`su-sheet--${variant}`, 'su-page-gutters')}
      style={dress}
      data-variant={variant}
    >
      {/* Top bar — a labelled section, not a <header>: outside a <main> a
          header is a banner landmark, a second one beside the Union bar. It
          carries `data-print="hide"`, the print stylesheet's chrome rule.
          At rest it is not there: the page starts with the chapter band, whose
          corner holds the sheet's controls. Its anchor is sticky with no
          height, so scrolling past the band fades the bar in over the page —
          seamed (rule + drop shadow), with the condensed name + vitals —
          without moving anything under it.

          `layer.sticky`, over the entity cards' control rails (a local z 3). Its ground is the page's own,
          never a tone wash (ruleset §4.1). */}
      {split && banner && <div className="su-sheet-lead">{banner}</div>}
      {createElement(
        'st-sheet',
        { ref: setSheet, class: cn('su-kit-sheet', 'su-split'), halves: split },
        !phone && (
          <section
            slot="bar"
            aria-label={buildSheetCopy('sheetControls')}
            aria-hidden={!condensed}
            data-print="hide"
            className="su-sheet-gutter su-sheet-bar"
            style={condensed ? BAR_SHOWN : BAR_HIDDEN}
          >
            {/* Condensed identity + live MiniStat strip. At rest this is hidden —
              the entity name lives once, in the poster hero below. Once the
              hero scrolls out of view it fades in the name stamp + kind pill +
              at-a-glance readouts so the anchored bar keeps them in view. */}
            <div
              data-sheet-strip=""
              aria-hidden={!condensed}
              style={condensed ? STRIP_SHOWN : STRIP_HIDDEN}
            >
              {/* The contents mount only while condensed: an invisible copy of
                the name ahead of the hero h1 was the first match for a text
                query, and a hidden duplicate is noise to every reader. */}
              {condensed && (
                <SheetBarStrip
                  title={title}
                  nameAside={nameAside}
                  kind={stamp ? `${KIND_LABEL[variant]} · ${stamp.name}` : KIND_LABEL[variant]}
                  items={strip}
                />
              )}
            </div>

            {/* Each LINKED UNIT as its header-only Mini, never a chip (C11), on
              the right beside the sheet actions: a
              hop straight to that pilot / mech / crawler, not a jump link to a
              section at the foot of the page. They ride the condensed state with
              the name and vitals: at rest the
              linked units are on screen in their own section, so the bar has
              nothing to add.

              `segments` already carries the wired set (it drives the mobile
              switcher below); the active one is this sheet, so it is skipped. */}
            <div className="su-sheet-bar__end" style={BAR_END}>
              {/* The tabs and Edit, the ways round a long sheet: a tab pressed
                here lands at its section's start. A sheet with no tabs keeps the
                band's acts. */}
              {condensed && tabbed && (
                <>
                  <SheetPages
                    {...tabNav}
                    inBar
                    onPick={() => section.current?.scrollIntoView({ block: 'start' })}
                  />
                  {band?.edit && <div className="su-sheet-bar__acts">{band.edit}</div>}
                </>
              )}
              {condensed && !tabbed && (band?.actions || actions) && (
                <div className="su-sheet-bar__acts">
                  {band?.actions}
                  {actions}
                </div>
              )}
            </div>
            {/* Its own row on a phone, under the name and the acts, so the bar
                never clips it (r6 E10); beside the acts from `sm`. */}
            {condensed && segments?.some(segment => !segment.active) && (
              <div className="su-sheet-bar__linked">
                <LinkedUnits
                  linked={segments
                    .filter(segment => !segment.active)
                    .map(segment => ({
                      key: segment.key,
                      kind: segment.key,
                      name: segment.name,
                      href: segment.href
                    }))}
                />
              </div>
            )}
          </section>
        ),

        <div slot="head" className="su-sheet-head su-split__head su-page-gutters">
          {/* A sheet the reader cannot change says so first: a strip on the band's
              top edge, over the name, at every width. */}
          {!split && banner && <div className="su-sheet-lead">{banner}</div>}
          <ChapterBand
            tone={BAND_TONE[variant]}
            {...(paint ? { fill: paint } : {})}
            // Written in place, the heading still goes by the name.
            {...(rename ? { titleLabel: `${title} ${KIND_LABEL[variant]}` } : {})}
            userMade={userMade !== undefined}
            asideAt="notch"
            corner={phone ? undefined : acts}
            onBand={split}
            {...(nameSize ? { titleSize: nameSize } : {})}
            aside={
              split ? undefined : (
                <>
                  <SheetBandStamps {...about} />
                  {doorNote}
                  {unitSwitch}
                </>
              )
            }
          >
            {rename ? <SheetTitle rename={rename} /> : (nicked?.name ?? title)}
            {/* "Stumpy · Mara Voss", to the eye and to a screen reader alike (r6 E20). */}
            {nameAside && !phone && (
              <>
                {' '}
                <span className="su-title-aka">
                  {buildSheetCopy('titleAka', { name: nameAside })}
                </span>
              </>
            )}
            {/* The kind is never stamped (EDL E9): the h1 says it to screen readers. */}
            <KindLabel kind={KIND_LABEL[variant]} />
          </ChapterBand>
          {phone && (
            <>
              <SheetLine
                {...about}
                aka={nameAside ?? (nicked ? `“${nicked.nickname}”` : undefined)}
              />
              {acts}
            </>
          )}
        </div>,

        // The strip, which `Strip` draws here: a split sheet's side half.
        <div slot="stats" className="su-sheet-stats">
          <div ref={setStats} className="su-sheet-stats__strip" />
        </div>,

        // The tabs, in the header over the page. Inside Play the cockpit owns
        // the address: they swap in place.
        tabbed && (
          <div slot="pages" className="su-sheet-pages">
            <SheetPages {...tabNav} />
          </div>
        ),
        split && pair.length > 1 && (
          <div slot="actions" className="su-sheet-switch">
            {unitSwitch}
          </div>
        ),

        // Body slabs. The body owns the hero, so it takes the hero's top padding.
        <div ref={section} className="su-sheet-section-start" style={BODY_FRAME}>
          <div className="su-sheet-live-body">
            {/* A sheet is a play surface you read down, not an index you
              navigate out of: its cards' feet link no books (`referenceLinks`). */}
            <EntitySurfaceProvider value={NO_REFERENCE_LINK}>
              {out && (
                // A state the sheet is in, not an error: a polite status (chrome K8).
                <p role="status" style={OUT_NOTE}>
                  {out.note}
                </p>
              )}
              {lead}
              {/* A stat's label opens what the number means (r4 E21). */}
              <StatMeanings>
                <StripSlot.Provider value={stats}>
                  <StripWho.Provider
                    value={
                      split && (
                        <>
                          {phone ? <SheetMarks {...about} /> : <SheetWho {...about} />}
                          {doorNote}
                        </>
                      )
                    }
                  >
                    <StripPhone.Provider
                      value={phone ? (shown === 'sheet' ? 'marks' : 'counters') : null}
                    >
                      <SheetTabContext.Provider value={shown}>
                        <SheetTabGoContext.Provider value={split ? tabNav : null}>
                          {/* Once the stats row is there, so the strip mounts in it once. */}
                          {/* On Log and Party the body draws its strip alone, and the page goes under it. */}
                          {stats && renderBody()}
                          {stats && shown === 'log' && log}
                          {stats && shown === 'party' && party}
                          {stats && linkedSheet && (
                            <Fragment key={linkedSheet.tab}>{linkedSheet.sheet()}</Fragment>
                          )}
                        </SheetTabGoContext.Provider>
                      </SheetTabContext.Provider>
                    </StripPhone.Provider>
                  </StripWho.Provider>
                </StripSlot.Provider>
              </StatMeanings>
            </EntitySurfaceProvider>
          </div>
        </div>
      )}
    </main>
  )
}
