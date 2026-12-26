/**
 * The typed token scale — the TypeScript mirror of `src/styles/theme.css`, the
 * one token set. How tokens and stylesheet classes divide the work is in
 * `.claude/rules/styling.md`.
 *
 *   - **Plain `as const` literals, no `var()`.** A token is a value, readable
 *     from a style object, a test or a Node script with no DOM, so the scale
 *     works with no stylesheet loaded. `tokens.parity.test.ts` asserts these
 *     literals agree with `theme.css`.
 *   - **Names match theme.css.** A camelCase key maps to its kebab-case custom
 *     property mechanically (`ink75` → `--color-ink-75`, `displayLg` →
 *     `--text-display-lg`, `wkBg2` → `wk-bg-2`, `tl1` → `tl-1`), which is what
 *     lets the parity test compare the two files without a mapping table.
 */

/**
 * Type faces. TWO, no aliases: Barlow for body and values, Barlow Semi
 * Condensed for the all-caps chrome (stamps, labels, eyebrows).
 */
export const font = {
  body: 'var(--font-barlow)',
  cond: 'var(--font-barlow-cond)'
} as const

/**
 * The spacing rhythm, keyed by its own pixel value.
 *
 * Keyed by pixels rather than by an invented `xs`/`sm`/`lg` vocabulary:
 * `space[8]` is 8px.
 */
export const space = {
  2: '2px',
  4: '4px',
  6: '6px',
  8: '8px',
  12: '12px',
  14: '14px',
  16: '16px',
  20: '20px',
  24: '24px',
  28: '28px',
  32: '32px',
  40: '40px',
  48: '48px',
  64: '64px'
} as const

/**
 * The app's three Sizes (`styles/sizing.ts`): the one height of every control
 * drawn at that Size, on every pointer and screen (hard rule R12). Mini is a
 * chip and the controls riding a chip line, Compact a button, switch or bar
 * control, Full a page field or primary action.
 */
export const size = {
  mini: '18px',
  compact: '32px',
  full: '44px'
} as const

/**
 * The icon Sizes (chrome K11): a glyph is its line's Size, Mini
 * 12px on a chip line, Compact 14px on a button or bar line, Full 18px on a
 * page field or primary action, always at lucide's default stroke (2). Numbers,
 * since lucide's `size` takes one. No stylesheet twin: an icon's size is its
 * prop, never a CSS width (`bun run check styling`, `controls/icon-size`).
 */
export const iconSize = {
  mini: 12,
  compact: 14,
  full: 18
} as const

/**
 * The stacking layers, lowest first — the only z-index values above a page's
 * own local stacking (`--z-*` in theme.css). A sticky bar sits under a page
 * popover (play's bar; `PopoverPanel` opens in the top layer instead), which sits under every overlay (the masthead, a dialog and its
 * scrim, a drawer, a tooltip or peek); a menu hanging off the masthead, or a
 * stamp riding a dialog's frame, sits above them; the skip link tops all.
 */
export const layer = {
  sticky: 40,
  popover: 45,
  overlay: 50,
  menu: 60,
  skip: 100
} as const

/**
 * The one lift (`--shadow-lift`, chrome K4): what floats over the page casts
 * it, in warm ink (`ink50`). The focus ring is the only other shadow.
 */
export const shadow = {
  lift: '0 14px 28px -14px rgb(40 32 25 / 0.5)'
} as const

/**
 * Motion (chrome K3): `fast` for a state change (colour, opacity, a
 * shadow), `base` for a move (transform, a slide, a float), `phase` a screen's
 * phase changing (Play's bar and foot recolouring with the Situation), `loop`
 * the period of a loading loop (`--dur-*`).
 * @testOnly
 */
export const duration = {
  fast: '120ms',
  base: '150ms',
  phase: '400ms',
  loop: '2s'
} as const

/** The one easing (`--ease`), for every transition and animation. */
export const ease = 'cubic-bezier(0.4, 0, 0.2, 1)'

// The breakpoint ladder: a module of its own, so the page's script reads a rung
// without this file's whole scale.
export { widthAtLeast } from './breakpoint'

/**
 * The type ladder (ruleset §4.8): every font size is one of these rungs, named
 * by role and shared by every surface; `bun run check styling`
 * (`hierarchy/font-size-rung`) rejects any other size, by name or by literal.
 *
 *   chip      12px   THE FLOOR: the label under a figure, stamps, badges
 *   body      14px   dense rows, facts, controls, hints, notes
 *   lede      16px   reading text
 *   readout   18px   an item's or a box's name, a row's figure
 *   title     24px   a section's head
 *   displayLg 32px   a big figure; a phone's page title
 *   chapter   44px   a page's title (from 40rem)
 *   vital     64px   a sheet's vital, read across the table
 *
 * Each rung is written in rem (the px above is its size at the browser's
 * default 16px), so a reader who sets a larger text size gets a larger
 * ladder (§4.8). Nothing sits under 12px (ruleset §4.6, `tokens/type-floor`).
 */
export const fontSize = {
  chip: '0.75rem',
  body: '0.875rem',
  lede: '1rem',
  readout: '1.125rem',
  title: '1.5rem',
  displayLg: '2rem',
  /** A page's title from 40rem (phones take `displayLg`). */
  chapter: '2.75rem',
  /** A sheet's vital, the one number read across a table. */
  vital: '4rem'
} as const

/** Font weights in use. Barlow ships the whole range; these are the rungs used. */
export const weight = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800
} as const

/**
 * The caps tracking ladder (ruleset §4.2). `capsTight` (0.04em) is the
 * canonical stamp/label tracking; `eyebrow` (0.22em) is the brand caption only.
 */
export const tracking = {
  capsTight: '0.04em',
  capsSnug: '0.06em',
  caps: '0.08em',
  capsWide: '0.12em',
  eyebrow: '0.22em'
} as const

/**
 * The ONE radius vocabulary (ruleset §4.4). Pick by ROLE, not by which number
 * is nearest:
 *
 *   pip    tracker pips
 *   badge  the stamp-chip family
 *   card   everything that frames or floats and is no entity: a button,
 *          field, box, dialog, popup, toast, pick card
 *
 * Entity frames and stamps are square: they set no radius.
 *
 * The radius ladder is a *closed* role vocabulary: 3px is `card`, the one
 * rounding for a frame; there is no second (`tokens/radius-panel`, hard rule
 * §4.4). A new radius names its role here rather than a raw value.
 */
export const radius = {
  pip: '1px',
  badge: '2px',
  card: '3px'
} as const

/**
 * Border weights, one meaning each (design-spec §1.3 / ruleset §4.3):
 *
 *   hairline  1px    plain rules
 *   chrome    1.5px  buttons, inputs, panels, rows, pips
 *   pill      2px    pills / status badges / dividers
 *   entity    3px    entity cards + hero header
 *   poster    6px    a poster's frame (`OgCard`, `BrandCard`): twice the
 *                    entity card's, so it reads as 2px at 400px wide
 */
export const borderWidth = {
  hairline: '1px',
  chrome: '1.5px',
  pill: '2px',
  /** The entity card's frame one size down: 3 → 2 → 1.5px (ruleset §4.3). */
  entityCompact: '2px',
  entity: '3px',
  poster: '6px'
} as const

/**
 * The base colour values. Not exported directly — `color` below re-exports
 * these alongside the semantic aliases that point at them, so an alias stays an
 * alias (retone `pilot` and `sheetPilot` follows) instead of being a second
 * literal of the same number. theme.css keeps no shadow `su-*` family of
 * literals for the same reason, and the aliasing is not flattened here.
 */
const base = {
  // — Tech Level blues —
  tl1: 'rgb(115, 201, 230)',
  tl2: 'rgb(87, 169, 200)',
  /** One step lighter than the earlier TL3 (68, 135, 162), so ink clears 4.5:1 on it. */
  tl3: 'rgb(83, 145, 169)',
  tl4: 'rgb(48, 107, 128)',
  tl5: 'rgb(30, 83, 100)',
  tl6: 'rgb(6, 52, 65)',
  // Non-numeric equipment tiers (Core Book p.3): Bio + Nanite.
  tlB: 'rgb(86, 156, 104)',
  /** One step deeper than the earlier Nanite (146, 109, 184), so paper clears 4.5:1 on it. */
  tlN: 'rgb(134, 100, 169)',

  // — Entity colours: hue encodes ontology (ruleset §3/§4.1) —
  pilot: 'rgb(239, 137, 79)',
  pilotLight: 'rgb(245, 193, 163)',
  mech: 'rgb(122, 151, 138)',
  crawler: 'rgb(206, 88, 152)',
  /** The deeper crawler band that carries paper text (4.6:1) — crawler pink
   *  carries neither ink nor paper at 4.5:1 (ruleset §3.8). */
  crawlerBand: 'rgb(184, 74, 134)',
  /** The navy band of an encounter and Play's Mediator Scene, carrying paper
   *  text at 8.8:1. The Denizens chapter and an NPC wear `adversary`. */
  denizenBand: 'rgb(47, 74, 102)',
  /** The world/opposition schemas — creatures, bio-titans, factions, npcs,
   *  meld, squads — and the Denizens chapter's band. NOT the action rust,
   *  despite the tone. */
  adversary: 'rgb(140, 75, 56)',
  /** A page's coloured side, by section (`components/atoms/wallPaint.ts`): the
   *  band's colour in the light look, a deep one in the dark; `wallInk` prints on
   *  the three that take ink. */
  wallRules: 'rgb(143, 195, 216)',
  wallPilot: 'rgb(239, 137, 79)',
  wallMech: 'rgb(122, 151, 138)',
  wallCrawler: 'rgb(184, 74, 134)',
  wallAdversary: 'rgb(140, 75, 56)',
  wallNone: 'rgb(146, 141, 136)',
  wallInk: 'rgb(40, 32, 25)',
  /** The adversary brown as text or a frame. */
  adversaryInk: 'rgb(140, 75, 56)',

  // — Class ability-tier ramp (owner's call): Advanced and Hybrid rust, and
  //   the Hybrid Classes with them. Core and Legendary reuse pilot/crawler. —
  tierHybrid: 'rgb(183, 65, 14)',

  /** The Heat guide's own red (R44): its band and its tile. Carries
   *  paper. */
  heat: 'rgb(166, 38, 34)',

  /** Discord's dark blurple (its own button hover): the SRD home page's Discord
   *  block and the Discord page's band and command panels, the one exception
   *  to the tone palette. Its
   *  #5865f2 carries paper under 4.5:1. */
  discord: 'rgb(71, 82, 196)',

  // — Status (Intact / Damaged / Destroyed): the warm state ramp. The Discord
  //   bot's roll tiers share three of these values (`DISCORD_ROLL_ACCENT`);
  //   the tiers themselves are the bot's alone, never the web's (ruleset §3.4) —
  statusOk: 'rgb(111, 138, 74)',
  statusWarn: 'rgb(192, 122, 47)',
  statusBad: 'rgb(176, 67, 43)',
  /** `statusBad` where it is TEXT on the page's ground, not a fill. */
  badInk: 'rgb(156, 31, 31)',

  // — Ink / paper / action —
  ink: 'rgb(40, 32, 25)',
  ink2: 'rgb(70, 61, 49)',
  /** The dark header ground: the chrome's, header and footer alike (K13). */
  inkDeep: 'rgb(27, 23, 18)',

  /** Ink where it is a FILL: a chip, a dark button, an ink band, all carrying paper.
   *  Ink's own value, but it stays dark in the dark look, where `ink` turns light. */
  stamp: 'rgb(40, 32, 25)',
  /** A stamp under the pointer. */
  stampHi: 'rgb(70, 61, 49)',
  /** Ink printed on a coloured band. A band keeps its colour in the dark look, so
   *  this stays dark there too. */
  toneInk: 'rgb(40, 32, 25)',
  /** What is chosen (a picked row, the open tab, a pressed option): an ink block,
   *  which the dark look turns to paper so it still stands out. */
  picked: 'rgb(40, 32, 25)',
  /** Printed on `picked`. */
  onPicked: 'rgb(251, 250, 247)',

  /** Ink at opacity — hairlines, placeholders, ghosts, disabled fills and
   *  shadows. Warm ink at opacity reads as the same material at distance,
   *  which a true-neutral grey does not against warm paper.
   *
   *  An `/NN` alpha with no rung here is never rounded to a neighbouring
   *  one: it ports as the `color-mix()` it was compiled to. */
  ink85: 'rgb(40 32 25 / 0.85)',
  ink75: 'rgb(40 32 25 / 0.75)',
  /** ModalShell's scrim edge. */
  ink60: 'rgb(40 32 25 / 0.6)',
  ink50: 'rgb(40 32 25 / 0.5)',
  ink40: 'rgb(40 32 25 / 0.4)',
  /** SlabSection's fold square. */
  ink35: 'rgb(40 32 25 / 0.35)',
  ink30: 'rgb(40 32 25 / 0.3)',
  ink20: 'rgb(40 32 25 / 0.2)',
  ink15: 'rgb(40 32 25 / 0.15)',
  ink10: 'rgb(40 32 25 / 0.1)',
  ink8: 'rgb(40 32 25 / 0.08)',
  /** The faintest rung on the ramp — RosterSkeleton's resting shimmer. */
  ink5: 'rgb(40 32 25 / 0.05)',

  /** The ONE light surface (ruleset §4.1) — a near-white warm paper. Pure
   *  white is retired from the UI; the only survivor is the print sheet. */
  paper: 'rgb(251, 250, 247)',
  /** Paper as a SURFACE: cards, fields, plates. `paper` itself is the light print
   *  on a tone or a stamp, so only this one goes dark in the dark look. */
  surface: 'rgb(251, 250, 247)',
  /** Paper as a FOREGROUND — text and hairlines printed onto a tone or a dark
   *  ground. Paper as a background is always the flat `surface`. */
  paper60: 'rgb(251 250 247 / 0.6)',
  /** The de-emphasised rung ON a tone or dark ground — the inverse counterpart
   *  of `wkMuted`, which only clears AA on the light grounds: `Stat`'s
   *  `inverse` skin. */
  paper70: 'rgb(251 250 247 / 0.7)',
  paper30: 'rgb(251 250 247 / 0.3)',
  /** Near-opaque paper: text on an ink band (the bar's, a roll table's). */
  paper85: 'rgb(251 250 247 / 0.85)',
  /** MobileSearchDialog's hairline on a tone. */
  paper15: 'rgb(251 250 247 / 0.15)',

  /** THE single action colour. */
  rust: 'rgb(168, 82, 34)',
  rustHi: 'rgb(138, 64, 25)',
  /** The action colour where it is TEXT or a line on the page's ground, not a fill. */
  rustInk: 'rgb(168, 82, 34)',
  /** The book's cream as RollTable banding; the page ground (`wkBg`) is the same cream. */
  bandCream: 'rgb(243, 237, 226)',

  // — Workshop (light) ground: the step off-paper that makes a card read as a
  //   panel —
  /** The page ground: the book's own paper (ruleset §4.1). */
  wkBg: 'rgb(243, 237, 226)',
  wkBg2: 'rgb(215, 230, 238)',
  /** The muted secondary-text tone — warm, like the paper — toned to clear
   *  WCAG AA on all three grounds it lands on (paper 5.73:1 · wkBg 5.07:1 ·
   *  wkBg2 4.68:1). */
  wkMuted: 'rgb(107, 98, 87)',
  /** Muted text on a banded row, where `wkMuted` misses AA on a kind's tint: 78% ink. */
  bandMuted: 'rgb(40 32 25 / 0.78)',
  /** NON-TEXT ONLY — 2.03:1 on paper. A hairline/divider tone. */
  wkFaint: 'rgb(167, 180, 189)',
  /** The desk beside the page column: the page ground a sixth toward ink. */
  desk: 'rgb(209, 203, 193)',
  /** Advisory/info rule. */
  wkLine: 'rgb(143, 195, 216)',
  /** Game-state accent. */
  wkAccent: 'rgb(125, 206, 235)',

  // — Attention fills that are neither an ontology hue nor a status overlay —
  caution: 'rgb(215, 195, 125)',
  /** Banner's caution wash — the advisory fill behind its caution border. */
  caution25: 'rgb(215 195 125 / 0.25)',

  // — Cargo (storage) accent —
  cargo: 'rgb(156, 122, 62)',

  // — Sheet "deep" tones that are literals rather than aliases —
  /** A LITERAL holding ink's value, never an alias of `rust`: rust means "do
   *  something" and nothing may alias it (ruleset §3.1). Pilot-deep is
   *  ink. */
  sheetPilotDeep: 'rgb(40, 32, 25)',
  sheetMechDeep: 'rgb(47, 67, 56)',
  sheetCrawlerDeep: 'rgb(126, 42, 91)'
} as const

/**
 * The closed colour set (ruleset §0/§4.1). One name per colour: there is no
 * second spelling of any value here, which is what makes a law like "rust =
 * action, only action" auditable by search.
 */
export const color = {
  ...base,

  // — Sheet tones (live sheets): base + deep pairs —
  sheetPilot: base.pilot,
  sheetMech: base.mech,
  sheetCrawler: base.crawler,
  /** The shared-table ontology (ADR-030). Blue, so a Game row never reads as
   *  the crawler row next to it. */
  sheetGame: base.wkAccent
} as const

/**
 * The dark look: the tokens that change under `<html data-theme="dark">`, and
 * what to. Every other token (the bands, the tones, paper as print) is the same
 * in both looks. theme.css's dark block mirrors this (`tokens.parity.test.ts`),
 * and `contrast.test.ts` measures both looks.
 */
export const darkColor = {
  ink: 'rgb(238, 232, 222)',
  ink2: 'rgb(208, 199, 185)',
  ink85: 'rgb(238 232 222 / 0.85)',
  ink75: 'rgb(238 232 222 / 0.75)',
  ink60: 'rgb(238 232 222 / 0.6)',
  ink50: 'rgb(238 232 222 / 0.5)',
  ink40: 'rgb(238 232 222 / 0.4)',
  ink35: 'rgb(238 232 222 / 0.35)',
  ink30: 'rgb(238 232 222 / 0.3)',
  ink20: 'rgb(238 232 222 / 0.2)',
  ink15: 'rgb(238 232 222 / 0.15)',
  ink10: 'rgb(238 232 222 / 0.1)',
  ink8: 'rgb(238 232 222 / 0.08)',
  ink5: 'rgb(238 232 222 / 0.05)',
  picked: 'rgb(238, 232, 222)',
  onPicked: 'rgb(40, 32, 25)',
  stamp: 'rgb(62, 53, 43)',
  stampHi: 'rgb(97, 84, 69)',
  surface: 'rgb(37, 31, 25)',
  rustInk: 'rgb(226, 134, 82)',
  badInk: 'rgb(232, 128, 104)',
  bandCream: 'rgb(52, 44, 35)',
  wkBg: 'rgb(48, 40, 29)',
  wkBg2: 'rgb(30, 46, 55)',
  wkMuted: 'rgb(190, 180, 166)',
  bandMuted: 'rgb(238 232 222 / 0.78)',
  wkFaint: 'rgb(92, 84, 74)',
  desk: 'rgb(16, 13, 10)',
  sheetPilotDeep: 'rgb(248, 168, 122)',
  sheetMechDeep: 'rgb(163, 195, 178)',
  sheetCrawlerDeep: 'rgb(226, 140, 190)',
  adversaryInk: 'rgb(222, 152, 130)',
  wallRules: 'rgb(44, 74, 87)',
  wallPilot: 'rgb(122, 61, 28)',
  wallMech: 'rgb(54, 72, 63)',
  wallCrawler: 'rgb(107, 44, 80)',
  wallAdversary: 'rgb(90, 48, 36)',
  wallNone: 'rgb(61, 56, 49)',
  wallInk: 'rgb(238, 232, 222)'
} as const satisfies Partial<Record<keyof typeof color, string>>

const property = (key: string) =>
  `--color-${key
    .replace(/([A-Z])/g, '-$1')
    .replace(/([a-zA-Z])(\d+)/g, '$1-$2')
    .toLowerCase()}`

/**
 * The tokens the dark look changes, as `var()` references: what an inline style
 * uses, since a literal there would keep its light value in both looks.
 */
export const themed = Object.fromEntries(
  Object.keys(darkColor).map(key => [key, `var(${property(key)})`])
) as { readonly [K in keyof typeof darkColor]: string }

/**
 * The light speckle (ruleset §3.5 "Texture") — the printed book's
 * bands and banners are speckled, so ours are, generated in code.
 *
 * `texture` holds the overlay opacities, which a stylesheet can read too
 * (`--texture-*` in theme.css; `tokens.parity.test.ts` holds them equal). The
 * filter primitives in `speckle` below have no CSS consumer — they are SVG
 * filter attributes — so they live here alone.
 *
 * Grain, not shading: nothing interpolates between colours. Where it goes is
 * a law with a guard behind it (`tokens/texture-placement`): ink speckle on
 * colour bands and tone headers, paper flecks on ink grounds — never on
 * paper, buttons, fields, Play or tooltips.
 */
export const texture = {
  blotOpacity: '0.4',
  speckOpacity: '0.35',
  fleckOpacity: '0.55'
} as const

/**
 * The three speckle filters, by the ids the origin named them (`su-blot`,
 * `su-speck`, `su-fleck`). Each is `feTurbulence` noise thresholded to hard
 * specks by an `feColorMatrix` alpha row (`gain · noise + threshold`), then
 * composited onto a flat fill. The thresholds are the QUIETER set —
 * the "light speckle" chosen over the heavy one (−17.8 / −14.2 / −14.7).
 *
 * The two grains:
 *   - `ink`   — blot + speck, filled with `ink`: the speckle on a colour band
 *               or a tone header.
 *   - `paper` — fleck, filled with `wkBg` (the book's paper): the flecks on a
 *               dark ground — the Union bar, an ink banner, a unit stamp.
 */
export const speckle = {
  filters: {
    blot: {
      id: 'su-blot',
      baseFrequency: '0.32',
      numOctaves: 2,
      seed: 3,
      gain: 26,
      threshold: -20.4
    },
    speck: {
      id: 'su-speck',
      baseFrequency: '0.85',
      numOctaves: 2,
      seed: 10,
      gain: 22,
      threshold: -16.9
    },
    fleck: {
      id: 'su-fleck',
      baseFrequency: '0.5 0.9',
      numOctaves: 2,
      seed: 22,
      gain: 22,
      threshold: -17.3
    }
  },
  grains: {
    ink: [
      { filter: 'blot', fill: color.ink, opacity: texture.blotOpacity },
      { filter: 'speck', fill: color.ink, opacity: texture.speckOpacity }
    ],
    paper: [{ filter: 'fleck', fill: color.wkBg, opacity: texture.fleckOpacity }]
  }
} as const
