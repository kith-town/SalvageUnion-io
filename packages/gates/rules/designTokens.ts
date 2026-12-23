/**
 * Design-token laws — the `tokens` rule set of `tools/check-rule-sets.ts`.
 *
 * Nothing enforced these laws before this rule set. That absence is why the
 * `su-*` shadow token family survived: the drift was never raw hex (which reads
 * as obviously wrong), it was a parallel token family that *looked* sanctioned
 * at every call site.
 *
 * Why this must exist as a build step rather than a review habit: these tokens
 * are CSS custom properties, so a deleted token does not fail typecheck — the
 * `var()` that reads it simply resolves to nothing and the element renders
 * unstyled.
 * There is no compiler backstop for this class of mistake. This rule set is it.
 *
 * Every rule maps to a law in docs/design-system/ruleset.md, whose section its
 * `rule` field cites.
 *
 * ## Every rule is zero
 *
 * Every rule here is `zero`: any finding fails, and none has a baseline entry.
 * `raw-spacing` and `off-scale-space` (§4.4) were ratchets, burned to zero
 * before 4.0.0; the 10px rung `off-scale-space` counted is gone from the scale.
 * `rust-allowlist` (§3.1), `type-floor` (§4.6) and `texture-placement` (§3.5)
 * hold the Workshop Manual canon the ruleset ratifies. The Discord bot's
 * hex-integer accents are exempt from `raw-color` below (Discord's API takes
 * integers, not CSS). Making a zero rule stricter means fixing or exempting
 * what it newly finds in the same commit; there is no baseline to raise.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bareNumber,
  castsShadow,
  declaration,
  declaredValue,
  keepLengthLiteral,
  logicalLine,
  outsideTokens
} from '../lib/cssDeclarations'
import type { Exemption, Finding, Rule, RuleSet } from '../lib/ruleEngine'
import { isExempt, listFiles } from '../lib/ruleEngine'
import { assertScanFloor } from '../lib/scanFloor'
import { ignoredRules, markerProblems } from '../lib/tokenIgnore'
import { assertCoversWorkspaces } from '../lib/workspaceCoverage'
import { CHROME_RULE_IDS } from './chromeTokens'

const SCAN_DIRS = [
  'packages/salvageunion-reference/lib',
  // The DATASET, not just the code that reads it (`.json` included): a raw hex
  // in the data would be a second palette. The data names no colour (a guide's
  // tone is derived, `guideTone()`); scanning this directory keeps it so.
  'packages/salvageunion-reference/data',
  'apps/web/src',
  // The Astro shell's layouts, pages and components: an inline `style=` or a
  // `<style>` block there paints the same pages.
  'apps/web/astro',
  // An entire APP the guard could not see. Its accent colours restate the
  // palette as hex ints (the `0x` arm of raw-color), the form Discord's API
  // takes; those two files are exempt below, so a new literal anywhere else in
  // the bot still fails.
  'apps/discord-bot/src',
  'packages/game-domain/src'
]

// greembeem (a novelty page) is a static file under apps/web/public/, which this
// check does not scan, so it needs no raw-color exemption here.
const SCAN_EXTENSIONS = ['.ts', '.tsx', '.css', '.json', '.astro']

type TokenRule = Rule & {
  pattern: RegExp
  /** Files this rule never applies to (substring matches on the repo-relative path). */
  skip?: string[]
  /**
   * Keep a match only when this holds — for a law a pattern alone cannot
   * decide: "under 11px" needs arithmetic, and "on a forbidden surface" needs
   * the file's path and the rest of the line.
   */
  keep?: (match: string, line: string, file: string) => boolean
  /**
   * Read a declaration whose value starts on the next line (Biome puts each
   * layer of a multi-layer `box-shadow` on its own) as one line, joined up to
   * its `;`. The finding is reported on the declaration's first line.
   */
  joinValue?: boolean
}

/**
 * The px a font-size literal renders at, or `undefined` when it is not a
 * literal this can size (a retired rung's NAME, which is sub-floor by
 * definition). A unitless number is px, as a React style object reads it.
 */
export function fontSizePx(match: string): number | undefined {
  const m = match.match(/(\d*\.?\d+)(px|rem)?(?![\d.])/)
  if (!m) return undefined
  const n = Number(m[1])
  return m[2] === 'rem' ? n * 16 : n
}

/** The type floor (ruleset §4.6): nothing renders under 11px. */
const TYPE_FLOOR_PX = 11

/**
 * Where the light speckle may never sit (ruleset §3.5 "Texture"): buttons,
 * fields, Play and tooltips, by the files that draw them. Paper, the
 * fifth surface, is not a file — it is caught on the line instead (see
 * `PAPER_GROUND`).
 */
const TEXTURE_FORBIDDEN: readonly RegExp[] = [
  // Play and the Peek are NOT here (R10): their
  // brand-colour bands wear the speckle as the sheet's do; Play's ink-deep
  // ground, its cream and paper columns are paper-like grounds the
  // `PAPER_GROUND` line check and the e2e (`_texture.ts`, `design-walk.e2e.ts`) hold clean.
  // Buttons: Button, its recipe, and every *Button component.
  /Button\w*\.tsx?$/,
  /\/buttonVariants\.ts$/,
  // Fields: the input primitives.
  /\/(?:atoms|containers)\/(?:Field|FieldError|inputs|Radio|RadioCardGroup)\.tsx$/,
  /\/SearchField\.tsx$/,
  // Tooltips: the tooltip primitive.
  /Tooltip\w*\.tsx$/
]

/** A paper GROUND on the same line — the speckle never sits on paper. */
const PAPER_GROUND =
  /(?<![\w-])bg-paper(?![\w-])|background(?:-color|Color)?\s*:\s*(?:var\(--color-(?:paper|surface)\)|color\.paper\b|themed\.surface\b)/

/** Local stacking (chrome K4): a literal z-index up to this is a page's own. */
const LOCAL_Z_MAX = 3

/** The three Size heights (ruleset §4.7), the values `--size-*` owns, in px or rem. */
const SIZE_LITERAL = /(?<![\w.#-])(?:(?:18|32|44)px|(?:1\.125|2|2\.75)rem)(?![\w-])/

/**
 * A colour literal in any spelling: hex (3, 4, 6 or 8 digits), `rgb()`,
 * `hsl()`, `oklch()`, or a Discord `0x` integer. The guards are on `raw-color`.
 */
const COLOR_LITERAL =
  /(?<!&)#(?!\d{1,3}\b)(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b|(?<![a-zA-Z0-9])(?:rgba?|hsla?|oklch)\([^)]*\)|(?<![a-zA-Z0-9_])0x[0-9a-fA-F]{6}\b/

/**
 * What a colour property may not spell, beyond `COLOR_LITERAL`: an all-digit
 * 3-digit hex (`#000`, which prose cannot tell from a PR ref, so it is read
 * only in a colour's value) and a CSS named colour.
 */
const COLOR_VALUE_ONLY =
  /#\d{3}\b|(?<![\w.$-])(?:white|black|red|green|blue|yellow|orange|purple|pink|brown|gr[ae]y|silver|gold|navy|maroon|olive|lime|aqua|teal|fuchsia|cyan|magenta|beige|ivory|tan|khaki|crimson|coral|salmon|indigo|violet)(?![\w-])/

/** A declaration of a property that takes a colour. */
const COLOR_DECLARATION = declaration(
  '(?:background|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline|text-decoration|column-rule)(?:-color)?|color|fill|stroke|caret-color|accent-color|stop-color|box-shadow|text-shadow',
  '(?:background|border(?:Top|Right|Bottom|Left|Block|Inline)?(?:Start|End)?|outline|textDecoration|columnRule)(?:Color)?|color|fill|stroke|caretColor|accentColor|stopColor|boxShadow|textShadow'
)

const TOKEN_RULES: TokenRule[] = [
  {
    id: 'shadow-tokens',
    mode: 'zero',
    rule: 'ruleset §0/§4.1 — one closed colour set',
    fix: 'Use the canonical token: su-orange→pilot, su-orange-dark→rust, su-green→mech, su-green-dark→mech-dark, su-pink→crawler, su-black→ink, su-blue-pale→wk-bg, su-orange-light/su-peach→pilot-light, su-rust→adversary, su-paper→paper (or band-cream in RollTable bands), greys→ink-75/50/30/12/8.',
    // The `su-` colour family only. `.su-section-header` / `.su-print-hidden`
    // are plain CSS class names in an app stylesheet, not @theme tokens, so the
    // boundary here is the utility-prefix / var() form, not the bare string.
    pattern:
      /(?:\b(?:bg|text|border|ring|outline|fill|stroke|decoration|from|via|to|shadow|accent|caret|divide)-su-[a-z0-9-]+)|(?:--color-su-[a-z0-9-]+)/g
  },
  {
    id: 'raw-color',
    mode: 'zero',
    rule: 'ruleset §4.1 — colour lives in tokens, not call sites',
    fix: 'Add or reuse a token in theme.css (and its mirror in tokens.ts): `color.<name>` in a style object, `var(--color-<name>)` in a stylesheet rule. A translucent shade of a token is `color-mix(in oklab, var(--color-<name>) NN%, transparent)`.',
    // Two guards keep this from firing on things that only LOOK like hex:
    //
    // 1. Length is restricted to VALID CSS hex-colour lengths — 3, 4, 6, 8. A
    //    run of any OTHER length is not a colour, so `#30581` and `#10005`
    //    (5-digit GitHub issue references, e.g. `microsoft/TypeScript#30581`,
    //    and the `&#10005;` ✕ character entity) do not match. An open `{3,8}`
    //    would punish citing an issue number in a comment — the same
    //    provenance-degrading false positive as PR refs.
    //
    // 2. `(?!\d{1,3}\b)` still excludes a 3-digit ALL-numeric run (`#466`, a PR
    //    ref, is a valid *length* but never a colour anyone means); a `#000`
    //    in a colour's value is still caught, by arm 5.
    //
    // 3. `(?<!&)` excludes a `#` preceded by `&` — an HTML numeric character
    //    entity like `&#8599;` (↗) or `&#9670;` (◆) in JSX. A 4-digit entity is
    //    a valid hex *length*, so only the lookbehind can tell it from a colour.
    //
    // 4. The `rgb()` arm uses `(?<![a-zA-Z0-9])`, not `\b`: `_` is a WORD
    //    character, so `\b` never fires inside a bracketed class value, where
    //    `_` is the space separator, and every `shadow-[0_5px_18px_rgba(...)]`
    //    would be invisible to this rule — the exact place raw colour is most
    //    likely to hide, since there is no shadow token ladder to reach for
    //    instead. The lookbehind still refuses a letter or digit before `rgb`, so an
    //    identifier ending in it (`srgb(`) is not a false positive, while `_`,
    //    `(`, space and line-start all correctly count as a boundary.
    //
    // 5. `hsl()` and `oklch()` are colour literals as `rgb()` is. A colour
    //    PROPERTY's value is also read for a named colour (`'white'`) and an
    //    all-digit 3-digit hex (`#000`): there the context says it is a
    //    colour, where in prose the same run is a word or a PR ref.
    pattern: new RegExp(`${COLOR_DECLARATION.source}|${COLOR_LITERAL.source}`, 'g'),
    keep: (match, line, file) => {
      if (!/^[\w-]+\s*:/.test(match)) return true
      const value = outsideTokens(declaredValue(match))
      if (COLOR_LITERAL.test(value)) return true
      // In a stylesheet, only a declaration line: prose in a comment ("a
      // solid fill: rust at 40% is a pastel salmon") is not a value.
      if (file.endsWith('.css') && !/^\s*[\w-]+\s*:/.test(line)) return false
      return COLOR_VALUE_ONLY.test(value)
    }
  },
  {
    id: 'gradient',
    mode: 'zero',
    rule: 'ruleset §3.5 — no gradient SHADING (hard-stop patterns are allowed)',
    // The law bans smooth interpolation, not the CSS function — a gradient
    // whose stops are coincident paints flat bands and is a PATTERN. That
    // distinction is not reliably decidable by regex (stops can be var()s,
    // computed, or split across lines), so this matches every gradient and
    // sanctioned patterns are declared in EXEMPTIONS with a written reason.
    // Deliberately blunt: a false positive costs one exemption line, a false
    // negative lets real shading ship.
    fix: 'Use a solid token fill, or hard colour stops if you mean a pattern. Half-fills and X marks are clip-path or SVG, never gradient fills.',
    pattern: /linear-gradient|radial-gradient|conic-gradient/g
  },
  {
    id: 'type-floor',
    mode: 'zero',
    rule: 'ruleset §4.6 — the 11px type floor, no exceptions',
    // The floor (R12): the four rungs under 11px carried most of
    // the stamps and stat labels — exactly the words a player squints at
    // mid-combat. They were retired into `badge`, and this keeps them retired:
    // a retired rung's NAME is a finding (in any spelling — utility, custom
    // property, token key, caps-recipe class), and so is any LITERAL size
    // under 11px (an arbitrary utility, a CSS declaration, a style-object or
    // SVG `fontSize`).
    fix: 'Use `fontSize.badge` / `var(--text-badge)` / `text-badge` (11px) — the floor. A caps label at the floor reads at `tracking.capsSnug` (0.06em). Nothing renders smaller, seam and roll-table stamps included.',
    pattern:
      /(?<![\w-])text-(?:nano|micro|label(?:-lg)?)(?![\w-])|--text-(?:nano|micro|label(?:-lg)?)(?![\w-])|\bfontSize\.(?:nano|micro|label|labelLg)\b|\bsu-caps--(?:nano|micro|label(?:-lg)?)\b|text-\[\d*\.?\d+(?:px|rem)\]|font-size\s*:\s*\d*\.?\d+(?:px|rem)?(?![\w.])|\bfont[sS]ize\s*[=:]\s*\{?\s*['"`]?\d*\.?\d+(?:px|rem)?(?![\w.])/g,
    keep: match => {
      const px = fontSizePx(match)
      return px === undefined || px < TYPE_FLOOR_PX
    }
  },
  {
    id: 'rust-allowlist',
    mode: 'zero',
    rule: 'ruleset §3.1 — rust = action, only action (Button / buttonVariants / InlineRef)',
    // Rust had leaked into chrome as a brand accent — the ".io" and "Beta"
    // marks, section headings, the "you are here" state, link text, focus and
    // selection rings — and `--color-sheet-pilot-deep` aliased it outright, so
    // nothing on screen said "this does something" any more. Every spelling
    // of the rust family counts: the custom
    // property (rust, rust-hi, rust-25), a utility-style class under any
    // variant prefix, and the `color.rust*` token keys.
    fix: 'Rust is painted only by `Button` / `buttonVariants` (every action) and `InlineRef` (an inline link). A link in prose is `InlineRef`; a heading or a "here" state is ink (an ink Slab, an inverse stamp); a focus or selection ring is ink. Never alias a token to rust.',
    pattern:
      /--color-rust(?:-[a-z0-9]+)?(?![\w-])|\b(?:bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|fill|stroke|decoration|from|via|to|shadow|accent|caret|divide)-rust(?:-hi|-25)?(?![\w-])|\bcolor\.rust(?:Hi|25)?\b/g
  },
  {
    id: 'texture-placement',
    mode: 'zero',
    rule: 'ruleset §3.5.1 — the speckle sits on every brand-colour band and ink header, Play and the Peek included, never on paper, buttons, fields or tooltips',
    // The light speckle is ink grain on a colour band and paper
    // flecks on an ink ground, in every context (R10). On a button it reads
    // as dirt on the one thing that must read clean; on a field it fights the
    // text being typed; on a tooltip it is noise at glance size; and on paper
    // there is no band for it to belong to. A texture reference —
    // a filter id, a `--texture-*` property or the `texture` / `speckle`
    // tokens — is a finding in a file that draws one of those surfaces, or on
    // a line that also paints a paper ground.
    fix: 'Put the speckle on the colour band or ink ground behind the content (a chapter band, a tone header, an ink banner, the Union bar, a Play unit box’s band), never on paper, cream, Play’s ink-deep ground, a button, a field or a tooltip.',
    pattern:
      /\bsu-(?:blot|speck|fleck)\b|--texture-[a-z-]+|\b(?:texture|speckle)\.(?:blotOpacity|speckOpacity|fleckOpacity|filters|grains)\b|\btokens\.(?:texture|speckle)\b/g,
    keep: (_match, line, file) =>
      TEXTURE_FORBIDDEN.some(zone => zone.test(file)) || PAPER_GROUND.test(line)
  },
  {
    id: 'cool-ground',
    mode: 'zero',
    rule: 'ruleset §4.1 — one workshop ground; the cool `wk-bg-2` is off the closed palette',
    // The pale blue-grey (#d7e6ee) is what the page ground was before the brand
    // refresh moved it to the book's warm paper. It survived as a
    // second "ground" on a quiet chip and a search row, which put the cool
    // palette back on a warm page. Every spelling counts: the custom property,
    // a utility-style class under any prefix, and the `color.wkBg2` token key.
    // "Print" means the print stylesheet only (`apps/web/src/styles/build/print.css`,
    // all of it inside `@media print`), which whites the token out for paper;
    // theme.css / tokens.ts still DEFINE it and are exempt below like every
    // other definition rule.
    fix: 'Use the workshop ground: `color.wkBg` / `var(--color-wk-bg)` for the step off paper, or `color.paper` / `var(--color-paper)` for the surface itself.',
    pattern: /--color-wk-bg-2(?![\w-])|(?<![\w-])[a-z]+(?:-[trblxy])?-wk-bg-2(?![\w-])|\bwkBg2\b/g
  },
  {
    id: 'raw-tracking',
    mode: 'zero',
    rule: 'ruleset §4.2 — the tracking ladder is tokens only (§4.4)',
    // Letter-spacing is a five-rung ladder; a literal `0.1em` is a sixth rung
    // nobody chose. `0`, `normal` and the CSS-wide keywords are not tracking.
    fix: 'Use a rung of the ladder: `tracking.<rung>` in a style object, `var(--tracking-<rung>)` in a stylesheet — `capsTight` (0.04em) the label default, `capsSnug` (0.06em) at the 11px floor, `caps` (0.08em) chips, `capsWide` (0.12em) header stamps, `eyebrow` (0.22em) the brand caption. Body text takes no tracking (`normal`).',
    pattern: declaration('letter-spacing', 'letterSpacing'),
    keep: keepLengthLiteral
  },
  {
    id: 'size-literal',
    mode: 'zero',
    rule: 'ruleset §4.7 — a control height is a Size token (§4.4)',
    // 44, 32 and 18px (2.75, 2 and 1.125rem) are the Full, Compact and Mini
    // Sizes. Spelled as a literal, a height stops following the Size: the
    // control drifts from its siblings when the token moves.
    fix: 'Use the Size: `size.full` / `var(--size-full)` (44px), `size.compact` / `var(--size-compact)` (32px), `size.mini` / `var(--size-mini)` (18px). An icon takes `iconSize`, not a height.',
    // Heights, and `min-width` (a square control's other half); a plain width
    // is a column or a box, not a Size.
    pattern: declaration(
      '(?:min-|max-)?(?:height|block-size)|min-width',
      '(?:min|max)?(?:[hH]eight|[bB]lockSize)|minWidth'
    ),
    keep: match => {
      const value = declaredValue(match)
      return (
        SIZE_LITERAL.test(outsideTokens(value)) || [18, 32, 44].includes(bareNumber(value) ?? 0)
      )
    }
  },
  {
    id: 'ink-mix',
    mode: 'zero',
    rule: 'ruleset §4.1 — the ink ramp is warm ink at opacity, one rung per shade (§4.4)',
    // A second spelling of `--color-ink-NN`, or an opaque grey, which §4.1 rules out.
    fix: 'Use a rung of the ink ramp: `color.ink<NN>` / `var(--color-ink-<NN>)` (85, 75, 60, 55, 50, 40, 35, 30, 20, 15, 10, 8, 5). It is translucent over whatever ground it sits on; a shade with no rung takes the nearest one.',
    pattern:
      /color-mix\(\s*in\s+[a-z]+\s*,\s*(?:var\(--color-ink(?:-[a-z0-9]+)?\)|\$\{(?:tokens\.)?color\.ink\w*\})/g
  },
  {
    id: 'one-look-ground',
    mode: 'zero',
    rule: 'ruleset §4.1 — a ground follows the look: `ink` is text, `paper` print on a band',
    fix: 'As a ground use `--color-surface` (paper) or `--color-stamp` / `--color-stamp-hi` (the ink block): `var(--color-…)` in a stylesheet, `themed.surface` / `themed.stamp` in a style object. Text on a ground is `themed.ink` there.',
    pattern:
      /(?<![\w-])background(?:-color|Color)?\s*:\s*['"`]?(?:var\(--color-(?:paper|ink|ink-2)\)|(?:\$\{)?color\.(?:paper|ink|ink2)\b)|(?<![\w-])color\s*:\s*color\.(?:ink\d*|wkMuted)\b/g
  },
  {
    id: 'raw-border-width',
    mode: 'zero',
    rule: 'ruleset §4.3 — the border map, one meaning per weight (§4.4)',
    // Not outlines: the forced-colours fallback is a transparent one, and focus is K9's ring.
    fix: 'Use the weight for the role: `borderWidth.entity` / `var(--bw-entity)` (3px, a full card), `entityCompact` / `--bw-entity-compact` (2px, a Card below full, a Compact), `pill` / `--bw-pill` (2px), `chrome` / `--bw-chrome` (1.5px, controls), `hairline` / `--bw-hairline` (1px, value-cell frames and table rules).',
    pattern: declaration(
      'border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-width)?',
      'border(?:Top|Right|Bottom|Left|Block|Inline)?(?:Start|End)?(?:Width)?'
    ),
    keep: keepLengthLiteral
  },
  {
    id: 'raw-radius',
    mode: 'zero',
    rule: 'ruleset §4.4 — square entity frames, 3px for everything that frames or floats',
    fix: 'Use `radius.card` / `var(--radius-card)` (3px: a button, field, Box, dialog, popup, toast), `calc(var(--radius-card) - <frame>)` inside a frame; an entity frame or stamp sets none (square); `pip` and `badge` for those two.',
    pattern: declaration(
      'border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius',
      'border(?:Top|Bottom|Start|End)?(?:Left|Right|Start|End)?Radius'
    ),
    keep: keepLengthLiteral
  },
  {
    id: 'radius-panel',
    mode: 'zero',
    rule: 'ruleset §4.4 — one rounding for a frame: 3px, `radius.card`',
    // The 6px `panel` rung was a second frame rounding: a Panel, a pick card
    // and a doc page's aside wore it while every other frame was 3px. Its
    // token is deleted; this keeps a spelling of it from coming back, in a
    // style object or as a stylesheet's custom property.
    fix: 'Use `radius.card` / `var(--radius-card)` (3px): a frame that is no entity (a Box, a pick card, a dialog, a button) is 3px; an entity frame or stamp sets none (square).',
    pattern: /\bradius\.panel\b|--radius-panel(?![\w-])/g
  },
  {
    id: 'raw-shadow',
    mode: 'zero',
    rule: 'chrome K4 / ruleset §4.4 — one lift, in warm ink, for whatever floats',
    // Four hand-rolled lifts (two of them neutral black) were four depths of
    // "floating". The focus ring is `--focus-ring-shadow`, a custom property,
    // so it never reaches this pattern; rings and inset frames cast nothing
    // (`castsShadow`). A multi-layer value Biome splits over lines is read
    // whole (`joinValue`).
    fix: 'Use the lift: `shadow.lift` in a style object, `var(--shadow-lift)` in a stylesheet — for a popup, Peek plate, toast, dialog or sticky bar. Focus is `var(--focus-ring-shadow)`. A ring or frame is a spread-only (`0 0 0 Npx`) or inset box-shadow, which casts nothing.',
    pattern: declaration('box-shadow', 'boxShadow'),
    keep: match => castsShadow(declaredValue(match)),
    joinValue: true
  },
  {
    id: 'raw-z-index',
    mode: 'zero',
    rule: 'chrome K4 — above the page, z-index comes from `layer`',
    // 0–3 is a component's own stacking (a stamp over the frame it rides);
    // anything above competes with the page's layers and belongs to one.
    fix: 'Above the page, use a layer: `layer.<name>` / `var(--z-<name>)` — sticky (40), popover (45), overlay (50), menu (60), skip (100). Within a component, stack with 0–3.',
    pattern: declaration('z-index|zIndex', 'zIndex'),
    keep: match =>
      (outsideTokens(declaredValue(match)).match(/-?\d+/g) ?? []).some(n => Number(n) > LOCAL_Z_MAX)
  },
  {
    id: 'raw-spacing',
    mode: 'zero',
    rule: 'ruleset §4.4 — spacing on the scale: {2, 4, 6, 8, 12}px inside a block, 16 or 24px between',
    // A literal off the scale (3px, 7px, 22px, 0.6em…) is a layout move to
    // review, not a find-and-replace. A fit that is not spacing (a -1px
    // overlap, a face's side bearing, room under a pinned bar) takes a
    // `design-tokens-ignore(raw-spacing)` with its reason on the line.
    fix: 'Use the scale: `space[N]` / `var(--space-N)` — 2, 4, 6, 8 or 12 inside a block (12 the card gutter), 16 or 24 between blocks. A unitless number in a style object is px and counts. An off-scale literal moves to the nearest rung; check the page with `bun run shot`. A component fit, not spacing, takes `design-tokens-ignore(raw-spacing): <reason>` on its line.',
    pattern: declaration(
      '(?:padding|margin)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|(?:row-|column-)?gap',
      '(?:padding|margin)(?:Top|Right|Bottom|Left|Block|Inline)?(?:Start|End)?|(?:row|column)?[gG]ap'
    ),
    keep: keepLengthLiteral
  },
  {
    id: 'off-scale-space',
    mode: 'zero',
    rule: 'ruleset §4.4 — spacing on the scale: {2, 4, 6, 8, 12}px inside a block; `space[10]` is off it',
    // The token scale named a 10px rung (`space[10]`, `--space-10`), which
    // `raw-spacing`, reading literals, never saw: the chip wells drew 10px of
    // padding beside 8px through a token. Burned to zero, the rung is gone;
    // this keeps it from coming back.
    fix: 'Move to a rung on the scale: `space[8]` / `var(--space-8)` or `space[12]` / `var(--space-12)`, and check the page with `bun run shot`.',
    pattern: /(?<![\w-])(?:space\[10\]|--space-10)(?![\w-])/g,
    // Where the rung is defined: the token files, not a use.
    skip: ['apps/web/src/styles/theme.css', 'apps/web/src/design/tokens.ts']
  },
  {
    id: 'ignore-marker',
    mode: 'zero',
    rule: 'every waiver is named — a `design-tokens-ignore` waives the rules it names, with its reason',
    // A marker waives only the rules it names. One that names nothing, no
    // known rule or no reason waives nothing, and is a finding rather than a
    // silent no-op.
    fix: 'Write `design-tokens-ignore(<rule-id>): <reason>` — the tokens or chrome-tokens rule the line breaks (`raw-spacing`, `muted-note`, …), comma-separated for more than one, and why the literal is right here.',
    pattern: /design-tokens-ignore[^\n]*/g,
    keep: match => markerProblems(match, KNOWN_RULE_IDS).length > 0
  }
]

/** The rules a `design-tokens-ignore` may name: this set's and chrome-tokens'. */
const KNOWN_RULE_IDS: ReadonlySet<string> = new Set([
  ...TOKEN_RULES.map(r => r.id).filter(id => id !== 'ignore-marker'),
  ...CHROME_RULE_IDS
])

/**
 * Sanctioned literals. Each entry needs a reason — an exemption without a
 * justification is just a silent hole in the guardrail.
 */
const EXEMPTIONS: Exemption[] = [
  {
    file: 'apps/web/src/styles/theme.css',
    rules: ['raw-color', 'rust-allowlist', 'cool-ground'],
    reason:
      'The token definitions themselves — this file is where colour is allowed to be a literal, and where `--color-rust` is DEFINED (rust-allowlist governs who paints with it, not where it is declared).'
  },
  {
    file: 'apps/web/src/design/tokens.ts',
    rules: ['raw-color', 'cool-ground'],
    reason:
      'The TypeScript mirror of theme.css above: a token-definition file, so it is where colour is allowed to be a literal. Every value is ported verbatim from theme.css — nothing here is a new colour, and `src/design/__tests__/tokens.parity.test.ts` fails if the two ever disagree.'
  },
  {
    file: 'apps/web/src/components/atoms/Button.tsx',
    rules: ['rust-allowlist'],
    reason:
      'THE rust allowlist (ruleset §3.1): rust means "do something", and Button is the thing that does. Every action, in Play too, is painted here or by buttonVariants.'
  },
  {
    file: 'apps/web/src/components/atoms/buttonVariants.ts',
    rules: ['rust-allowlist'],
    reason:
      "THE rust allowlist (ruleset §3.1): Button's class-string recipe, which links styled as buttons use. Its stylesheet half is `.su-btn--primary` in styles/partials/button.css, whose rust lines carry a `design-tokens-ignore(rust-allowlist)` naming this allowlist (the file is shared, so it cannot be exempted whole)."
  },
  {
    file: 'apps/web/src/components/atoms/InlineRef.tsx',
    rules: ['rust-allowlist'],
    reason:
      'THE rust allowlist (ruleset §3.1): the one Reference exception — an inline link. Its paint lives in the stylesheet half, `.su-inline-ref--link` in styles/partials/inline-ref.css, whose rust lines carry a `design-tokens-ignore(rust-allowlist)` naming this allowlist; this entry keeps the component itself sanctioned to name rust.'
  },
  {
    file: 'packages/salvageunion-reference/lib/view/discordAccents.ts',
    rules: ['raw-color', 'rust-allowlist'],
    reason:
      "Discord's accent stripe takes a `0xRRGGBB` integer, never a CSS token, so every Discord accent (the reference cards' tones, the bot's roll ramp and its rust) mirrors the palette as integers, in this one file. A token-definition mirror like `design/tokens.ts`: every value is theme.css's, and `discordAccents.test.ts` fails if one drifts. Its one departure, ink painting the rules blue on Discord's dark theme, is written in the table's own comment. rust-allowlist rides along because the neutral accent IS `--color-rust`, named so the lockstep test can read it: the bot's system replies wear it, a Discord surface the §3.1 Button/InlineRef law does not reach."
  },
  {
    file: 'apps/discord-bot/src',
    rules: ['rust-allowlist'],
    reason:
      "Not a web surface. The bot's embed accent is rust in lockstep with theme.css (`themeLockstep.test.ts`), and Discord renders it as a container edge, not a button or a link; the matches here are the doc comments that cite `--color-rust` as that lockstep's source. Discord's own palette rules are the bot's (ruleset §3.4), not this allowlist's."
  },
  {
    file: 'apps/web/src/components/atoms/userMadeHatch.ts',
    rules: ['gradient'],
    reason:
      'The user-made hatch (ruleset §3.5 and §3.9): a HARD-STOP `repeating-linear-gradient(135deg, …)` — coincident stops on `--color-ink-20` over the band\'s own colour — so it paints rules and never blends. Ruled in the ruleset before it was built ("it joins EXEMPTIONS when it lands"); alone in its file so the exemption covers this one constant.'
  },
  {
    file: 'apps/web/src/styles/pilot-panel.css',
    rules: ['gradient', 'raw-color', 'raw-border-width', 'raw-shadow'],
    reason:
      'Ruleset §3.5 THE one-off: the .su-pilot-panel junk slab on srd /about (a torn-off hull panel with the dedication carved into it) is a CSS illustration, ruled a sanctioned one-off. It is the single place smooth shading is allowed, and it is allowed because it is a picture of salvaged junk rather than a UI surface. Not precedent — no second one-off without an explicit ruling. raw-color rides along because it is the SAME illustration: the rust, the painted hull, the rivet heads and the carved lettering are one picture, and a picture needs more shades than a UI palette has — the rivets alone spend nine greys on lit/worn/green/flush/hole. Tokenising them would add a dozen tokens nothing else could ever reuse. raw-border-width rides along for the same picture: the plate bevel is four light-catch and underside edges of 1 and 2px, drawn as borders, not frame weights, and raw-shadow for its rivets, whose inset bevels are the lighting of the picture, not a lift. Alone in its file (global.css imports it) so the exemption covers the picture only.'
  },
  {
    file: 'apps/web/src/components/referenceEntity/card/cardChrome.ts',
    rules: ['ink-mix'],
    reason:
      "A down entity's band: a damaged band dulls toward a grey and a destroyed one goes flat grey, ink mixed into PAPER, not over transparent. A band carries text, so it must be opaque: `foregroundOn` and `contrast.test.ts` read these `color-mix(in srgb, …)` values to hold its contrast, which a translucent rung over an unknown ground would not let them do. Not a shade of ink at opacity, so not the ramp's to spell."
  },
  {
    file: 'apps/web/src/styles/discord-reply.css',
    rules: ['raw-color', 'raw-border-width', 'raw-radius', 'raw-spacing'],
    reason:
      "EXTERNAL BRAND colours, not ours: the /discord page's screenshots (`reference/DiscordReply.tsx`) draw the bot's reply as Discord shows it, in Discord's dark-theme greys, its blurple and its link blue, with its 4px accent stripe and 3px button corners. A picture of Discord is recognisable BECAUSE it is Discord's, so resolving it to our tokens would misrepresent the app it pictures (the KofiButton rule for third-party marks). Alone in its file so the exemption covers the picture only."
  },
  {
    file: 'apps/web/src/components/atoms/KofiButton.tsx',
    rules: ['raw-color'],
    reason:
      "EXTERNAL BRAND colour, not ours. #2e66c4 is Ko-fi's blue, darkened: the widget sets its label in white on this fill, and Ko-fi's own #72a4f2 measured 2.5:1 against it where WCAG AA wants 4.5:1 (#2e66c4 gives 5.5:1 at nearly the same hue). The widget is recognisable BECAUSE it is blue, so resolving it to a Salvage Union token would misrepresent someone else's mark. This is the standing rule for third-party marks: a colour we source from an external brand keeps the external hue, and anything sourced to OUR design uses the canonical set."
  },
  {
    file: 'apps/web/src/styles/build/print.css',
    rules: ['raw-color', 'cool-ground', 'raw-border-width'],
    reason:
      'PRINT MEDIA. Inside `@media print` the surface is physical paper and the ink is real ink, so #fff / #000 are the correct values rather than the screen palette — warm paper (#fbfaf7) printed as a fill wastes toner and reads grey. theme.css already carves out exactly this exception in its paper note ("the only remaining #ffffff is one scoped exception: the @media print sheet"); this is that exception, in the app that owns the sheet. cool-ground rides along because the print sheet whites `--color-wk-bg-2` out with the other themed grounds, so nothing that still reads it prints a tint. raw-border-width rides along for the same paper: a printed frame is a 1px rule of real ink, not a screen border weight.'
  }
]

/**
 * Catastrophe floor for SCAN_DIRS, counted AFTER tests and generated files are
 * dropped: ~760 files today. See packages/gates/lib/scanFloor.ts for why this is
 * deliberately far below the real count (~65%).
 */
const SCAN_FLOOR = 500

function scannedFiles(root: string): string[] {
  return listFiles(root, SCAN_DIRS, SCAN_EXTENSIONS).filter(
    rel =>
      // Generated files and test fixtures are not authored surfaces. Tests are a
      // category rather than an EXEMPTIONS entry: a colour literal in a test is
      // an ASSERTION about behaviour (an arbitrary override passing through
      // untouched), and tokenising it would delete the test.
      !rel.includes('.gen.') &&
      !rel.includes('routeTree') &&
      !rel.includes('__tests__') &&
      !/\.test\.[tj]sx?$/.test(rel)
  )
}

/** Findings per rule for the given sources, keyed by repo-relative path. */
export function scanTokenSources(sources: ReadonlyMap<string, string>): Record<string, Finding[]> {
  const out: Record<string, Finding[]> = {}
  for (const rule of TOKEN_RULES) out[rule.id] = []
  for (const [rel, text] of sources) {
    const lines = text.split('\n')
    for (const rule of TOKEN_RULES) {
      if (isExempt(EXEMPTIONS, rel, rule.id)) continue
      if (rule.skip?.some(s => rel.includes(s))) continue
      lines.forEach((raw, i) => {
        const line = rule.joinValue ? logicalLine(lines, i) : raw
        // A line may opt out of a rule it names, with a reason; never out of
        // the rule that checks the marker itself.
        if (rule.id !== 'ignore-marker' && ignoredRules(line).has(rule.id)) return
        for (const match of line.match(rule.pattern) ?? []) {
          if (rule.keep && !rule.keep(match, line, rel)) continue
          out[rule.id]?.push({ file: rel, line: i + 1, detail: match })
        }
      })
    }
  }
  return out
}

export const designTokens: RuleSet = {
  id: 'tokens',
  label: 'design tokens',
  rules: TOKEN_RULES,
  exemptionsLive:
    'packages/gates/rules/designTokens.ts (or a `design-tokens-ignore(<rule-id>): <reason>` line comment)',
  preflight(root) {
    assertScanFloor('design tokens', scannedFiles(root).length, SCAN_FLOOR)
    // A workspace never added to SCAN_DIRS only makes the floor go up, so the
    // floor is blind to it. See packages/gates/lib/workspaceCoverage.ts.
    assertCoversWorkspaces('design tokens', SCAN_DIRS, {
      'packages/gates':
        'the gates themselves: the rule sets quote the literals they forbid, and nothing here renders.'
    })
  },
  scan(root) {
    const sources = new Map<string, string>()
    for (const rel of scannedFiles(root)) sources.set(rel, readFileSync(join(root, rel), 'utf8'))
    return scanTokenSources(sources)
  },
  summary: root => `${scannedFiles(root).length} files scanned`
}
