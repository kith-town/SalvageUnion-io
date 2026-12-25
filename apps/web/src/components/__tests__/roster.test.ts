import { describe, expect, test } from 'bun:test'
import * as appOnly from '../app'
import * as islands from '../index'

/** Both barrels: the islands' (`index.ts`) and what only the app draws (`app.ts`). */
const barrel = { ...islands, ...appOnly }

/**
 * The roster gate: `components/index.ts` and `components/app.ts` export exactly what a law
 * names, so a new parallel primitive cannot land without amending the law
 * first. Each value export sits under the law that sanctions it; types are
 * erased and not counted.
 *
 * To add an export: name it in its law (ruleset §5 or §6, hard-rules' chrome K-roles,
 * the EDL) or as a named composition, then list it here under that law. To
 * retire one: delete it from the barrel and from here.
 */
const ROSTER = {
  /** Ruleset §5, the irreducible set, and §6's merged homes (§6.1 the cost's box, §6.4 the section). */
  irreducible: [
    'Badge', // §5.1 Stamp, §5.3 Badge
    'Box', // §5.2 Frame
    'TitledBox', // §5.2 Frame, cut-out
    'Callout', // §5.2 a note
    'Stat', // §5.4 Well
    'StatColumn', // §5.4 Wells at the book's scale (§3.7)
    'VitalGauge', // §5.5 Gauge
    'Button', // §5.6 Btn
    'buttonVariants', // §5.6 Btn's recipe
    'Slab', // §5.7 Slab
    'SlabLookProvider', // §5.7 Slab: its look, set once a surface
    'useSlabLook', // §5.7 Slab: its look, read
    'SlabSection', // §6.4 Section
    'RollTableInstrument', // §5.8 RollTable
    'ActLine', // R16 a line that opens its rules, beside its one act
    'StatusBadge', // §5.9 Condition
    'ConditionMenu', // §5.9 Condition, as a control
    'ActivationCost', // §6.1 the cost's pointed box, the one standout
    'ChipButton', // §6.1 Badge: a chip that is its own control (R16)
    'Ledger', // §5.12 Ledger: a compared or picked list's table (L9)
    'TechLevel', // L4 a row's one rank stamp, the Tech Level swatch
    'pagePaint', // K13 a page's wall and what is written on it
    'FactLine', // E17 that line itself: damage, range, action, traits
    'factParts', // E17 what an action does, as the quiet line's words
    'Facts', // §3.7 a list of labelled values
    'Prose', // §3.7's words at length: a sheet's long text, folded
    'Strip', // §1.2 a Live Sheet's masthead
    'StripFigure', // §1.2 the masthead's fixed figures
    'StripNote', // §1.2 the masthead's short lines, written where they are read
    'StripRow', // §1.2 a row at the masthead's width (the Scrap pool)
    'FieldEditor', // a unit's name, written on its band
    'STRIP_ART', // §1.2 the masthead's art plate
    'RuleBreakMark' // R71 the one mark of a build past its rules, by its count
  ],
  /** the chrome laws (K1–K11) and hard rule R16. */
  chrome: [
    'PictureRadio', // R16 a picture plate that is a radio
    // K5 notices
    'ToasterMount',
    'toast',
    'ACTION_TOAST_MS', // K5 a toast with an action stays 20s
    'MOST_ACTION_TOASTS', // K5 one toast at a time (r7 A4)
    'toastRoll',
    'holdToastsOnTop', // K5 a screen whose foot is controls (a search) holds its toasts at the top
    'Banner',
    'FieldError',
    'CopiedIcon',
    'CopiedStatus',
    'useCopied',
    // K6 loading
    'Pending',
    'Skeleton',
    'SkeletonFrame',
    'RosterSkeleton',
    'SideGhosts',
    'Ghost',
    'loadingCopy',
    // K7 dialogs
    'ModalShell',
    'ConfirmDialog',
    'DialogActions',
    'PickDialog',
    // K8 empty and error states
    'EmptyState',
    'RecoveryPanel',
    // K9 focus
    'FOCUS_RING',
    'SkipLink',
    // K10 tabs, segmented, toggle
    'Tabs',
    'TabList',
    'Tab',
    'TabPanel',
    'Segmented',
    'SegmentedOption',
    'Switch', // K10: a standing setting drawn on or off
    'Toggle',
    'ToggleCard', // R16: an on/off whose face is a card (a choice's option)
    'ListPick', // R16: a line of a list the reader picks from (a sheet's Roll)
    'TrackStep', // R16: a step on a numbered track (the wizard rail, the Downtime track)
    // R16 one component per chrome role
    'Field',
    'Select',
    'Input',
    'Textarea',
    'Checkbox',
    'Radio',
    'RadioCardGroup',
    'Eyebrow',
    'PlateCite', // EDL E20 the printings under a Page's title
    'SearchField',
    'BreadcrumbTrail',
    'ChapterBandTrail',
    'CloseButton',
    'NextLabel',
    'InlineRef',
    'HeaderMenu',
    'PopoverPanel',
    'useModKeyHint',
    'useOverlayRoot', // the open modal dialog around a part, where the page's toasts are out of reach
    // §3.12 caps: the one recipe a label in caps asks
    'capsLabel',
    // The shell: the Union bar, its drawer and foot, the chapter band (ruleset Source 2, §3.11)
    'AppBar',
    'AccountHold',
    'AccountMenu',
    'NavDrawer',
    'Footer',
    'ChapterBand',
    'CHAPTER_BAND_COLOR',
    'CiteLine', // Source 2 the foot's citations, a bold `//` between
    'ToneStrip',
    'Speckle', // §3.5.1 the speckle on a band or an ink ground
    'SplitPage', // the split view every app page wears
    'PartTabs', // an app page's own parts, as tabs in its header
    'Part',
    'SplitFrame', // the split view a static page wears
    'sideNameSize', // its name's size, by how much of it there is
    'KofiButton',
    'Text',
    // Layout: a column, a wrapping row, equal columns, masonry
    'Stack',
    'Cluster',
    'Grid',
    'MasonryColumns',
    'MiniGrid' // EDL Mini, contentful (N3): a list of them as masonry
  ],
  /** The EDL's forms and modes, the entity module's face, and the Card and Page. */
  edl: [
    'Entity',
    'NeighbourRow', // a Page's neighbours: the foot's cut-outs (EDL form 5)
    'MiniGroup', // a Mini and the Minis that belong to it, one border (no nesting, E6)
    'Mention',
    'PeekHost',
    'EntitySurfaceProvider',
    'SELECT_DIM',
    'ReferenceEntityCard',
    'Content',
    'EntityDetailDialog', // the Page in a dialog (the app's open-in-place reading)
    'ActionMinis',
    'PatternListing',
    'EntityCardIdentityFooter', // Source 2: the foot band and its cite cut-out
    'EntityPageStamps',
    'resolveEntityPageMeta',
    'isLegalStartingPatternOf',
    'WhenDamaged',
    'EntityRollMini',
    'TokenChips', // a contentful Mini's facts and traits as a strip of their own (Play's open action)
    'EntityChoices',
    'LinkedUnits', // EDL: a linked unit is its header-only Mini, never a chip
    'damagedEffectOf',
    'Chips',
    'Art',
    'Head',
    'KindLabel',
    'Tag',
    'Tags',
    'traitTags',
    'relation',
    'mentionRef',
    'embeddedPeekAddress',
    'findPageRefs',
    'findNameRefs',
    'HomebrewStamp',
    'USER_MADE_HATCH',
    'quotePatternName',
    'navigateControl',
    'useDetailModal'
  ],
  /** Named compositions: product surfaces built from the above. */
  compositions: [
    'AbilityTrack',
    'abilityTreeNeighbours',
    'grantedByNeighbours',
    'BRAND_ART',
    'BrandCard',
    'OgCard',
    'ogCardForEntity',
    'OG_CARD_HEIGHT',
    'OG_CARD_WIDTH',
    'ogCardDescription',
    'ogCardThemeColor',
    'ogCardTitle',
    'ogReferenceAddressFits',
    'ContentsChapter',
    'CardImage', // an entity's art plate, the home page's hero
    'PhoneVitals', // a phone sheet's pinned vitals block
    'FrontPitch', // the home page's pitch
    'EntitySearcher',
    'SearchBox', // the kit's st-search driving a search's own field and list
    'defineSearchBox',
    'SearchListbox',
    'useSearchCombobox',
    'StartHere',
    'StatMeanings', // a sheet's stat labels open what the number means (r4 E21)
    'StripSlot', // a Live Sheet draws its strip in the shared sheet layout's stats row
    'StripWho', // the same row's head: who the unit is, from the sheet to its strip
    'StatMeaning', // one such label alone: the mech wizard's chassis legend (r6 F3)
    'ScrapSplit', // a build's Scrap in a narrow cell, broken between Tech Levels (r6 E4)
    'MarkdownSection',
    'RowSection',
    'PageTabs',
    'InlineMarkdown',
    'TraitProse',
    'Conditions',
    'AdderBox',
    'AdderField',
    'FeedLine',
    'FeedList',
    'FeedTime',
    'assetSrcSetFor',
    'heroImageSizes',
    'digestRollTable',
    'rollRangeLabel',
    'withNothingHappens',
    'digestColumnsTable',
    'trackForTree',
    'linesFromBreakdown',
    'summarizeBreakdown',
    'heatDangerFrom'
  ],
  /** The foundation: tokens, the one `cn`, the dice and the shared hooks. */
  foundation: [
    'tokens',
    'cn',
    'dieForTable',
    'rollD20',
    'rollForTable',
    'StripPhone',
    'useDisclosure',
    'useMediaQuery'
  ]
} as const satisfies Record<string, readonly string[]>

const rostered = Object.values(ROSTER).flat()

describe('the components roster', () => {
  test('lists each export once', () => {
    const twice = rostered.filter((name, index) => rostered.indexOf(name) !== index)
    expect(twice).toEqual([])
  })

  test('every barrel export is one a law names', () => {
    const unnamed = Object.keys(barrel)
      .filter(name => !rostered.includes(name as (typeof rostered)[number]))
      .sort()
    expect(
      unnamed,
      'a new export: name it in its law (ruleset §5/§6, the chrome K laws, the EDL) or as a composition, then add it to ROSTER'
    ).toEqual([])
  })

  test('every rostered name is still exported', () => {
    const exported = new Set(Object.keys(barrel))
    const gone = rostered.filter(name => !exported.has(name)).sort()
    expect(gone, 'a retired export: delete it from ROSTER').toEqual([])
  })
})
