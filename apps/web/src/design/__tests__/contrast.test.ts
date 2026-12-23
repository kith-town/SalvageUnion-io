import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RefEnumSchemaName, RefMetaEntity } from 'salvageunion-reference'
import { EntitySchemaNames, SalvageUnionReference } from 'salvageunion-reference'
import { CHAPTER_BAND_COLOR } from '../../components/atoms/chapterBandColor'
import { rollBandColor } from '../../components/compositions/rollTableBands'
import { resolveCardColors } from '../../components/referenceEntity/card/cardChrome'
import type { DomainTone } from '../../components/referenceEntity/card/entityCardTone'
import {
  entityGuideToneColor,
  resolveCardTone,
  resolveSchemaDomain
} from '../../components/referenceEntity/card/entityCardTone'
import { onTone, textBand } from '../../components/referenceEntity/referenceEntityHelpers'
import { readPackageStylesheet } from '../../styles/__tests__/packageStylesheet'
import type { Rgb } from '../contrast'
import {
  contrastRatio,
  foregroundOn,
  resolveColor,
  resolveColorOver,
  TEXT_CONTRAST
} from '../contrast'
import { color, darkColor, fontSize, weight } from '../tokens'

/**
 * Card-band contrast guard.
 *
 * Paper on every card band ("solid tones read white") fails: axe measured
 * 3.03:1 for a mech pattern's title and 3.99:1 for a guide's footer at 70%, and
 * against the whole palette paper fails on TL1 (1.79:1), pilot (2.41:1) and
 * mech (3.04:1) among others. The page scan cannot catch it: it visits only
 * nine SRD pages.
 *
 * So this measures every band a card can actually wear — the tones are read
 * off the dataset through the card's own resolver, not listed by hand — in
 * each state that repaints them (solid, damaged grey) and as the ink banner,
 * and asserts what WCAG 1.4.3 asks of the text printed there.
 */

const opaque = (css: string): Rgb => {
  const rgb = resolveColor(css)
  if (!rgb) throw new Error(`not an opaque colour: ${css}`)
  return rgb
}
const PAPER = opaque(color.paper)
const INK = opaque(color.ink)
const FOREGROUND = { paper: PAPER, ink: INK } as const

describe('resolveColor', () => {
  test('reads the colour syntaxes the bands are painted with', () => {
    expect(resolveColor('rgb(1, 2, 3)')).toEqual([1, 2, 3])
    expect(resolveColor('rgb(1 2 3)')).toEqual([1, 2, 3])
    expect(resolveColor('#ff8000')).toEqual([255, 128, 0])
    expect(resolveColor('black')).toEqual([0, 0, 0])
    expect(resolveColor('var(--color-tl-3)')).toEqual(opaque(color.tl3))
    expect(resolveColor('var(--color-tl-b)')).toEqual(opaque(color.tlB))
  })

  test('mixes in sRGB as `color-mix()` does, nested and with implied shares', () => {
    expect(resolveColor('color-mix(in srgb, white 50%, black)')).toEqual([127.5, 127.5, 127.5])
    expect(resolveColor('color-mix(in srgb, white, black 75%)')).toEqual([63.75, 63.75, 63.75])
    expect(resolveColor('color-mix(in srgb, white 60%, black 60%)')).toEqual([127.5, 127.5, 127.5])
    expect(
      resolveColor('color-mix(in srgb, color-mix(in srgb, white 50%, black) 50%, black)')
    ).toEqual([63.75, 63.75, 63.75])
  })

  test('refuses what it cannot know without the page', () => {
    // A translucent colour's paint depends on its ground; so does a mix whose
    // shares sum under 100%.
    expect(resolveColor('rgb(1 2 3 / 0.5)')).toBeUndefined()
    expect(resolveColor(color.paper70)).toBeUndefined()
    expect(resolveColor('color-mix(in srgb, white 20%, black 20%)')).toBeUndefined()
    expect(resolveColor('color-mix(in oklch, white 50%, black)')).toBeUndefined()
    expect(resolveColor('var(--color-not-a-token)')).toBeUndefined()
    expect(resolveColor('red')).toBeUndefined()
  })

  test('reads an alpha slash with or without spaces around it', () => {
    expect(resolveColor('rgb(1 2 3/0.5)')).toBeUndefined()
    expect(resolveColor('rgb(1 2 3 /0.5 )')).toBeUndefined()
    expect(resolveColor('rgb(1 2 3 )')).toEqual([1, 2, 3])
  })

  test('rejects a long run of spaces without backtracking (CodeQL js/polynomial-redos)', () => {
    const start = performance.now()
    // The old pattern took ~1.8 s on this input; the linear one well under 1 ms.
    expect(resolveColor(`rgb(1\t1\t1${' '.repeat(100_000)}`)).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(500)
  })

  test('an unresolvable band keeps the caller’s fallback', () => {
    expect(foregroundOn(undefined)).toBe('paper')
    expect(foregroundOn('var(--color-tl-1)')).toBe('ink')
    expect(onTone(undefined)).toBe('paper')
    expect(onTone('red', 'ink')).toBe('ink')
    expect(onTone('var(--color-tl-1)', 'paper')).toBe('ink')
  })
})

/** Every tone a card wears, read off the dataset by the card's own resolver. */
function everyCardTone(): Map<string, DomainTone> {
  const tones = new Map<string, DomainTone>()
  for (const schema of EntitySchemaNames) {
    if (!resolveSchemaDomain(schema)) continue
    const name = schema as RefEnumSchemaName
    for (const entity of SalvageUnionReference.findAllIn(name, () => true)) {
      const tone = resolveCardTone(name, entity as RefMetaEntity)
      tones.set(tone.bgColor ?? tone.bg ?? 'none', tone)
    }
  }
  return tones
}

type Band = { name: string; ground: Rgb | undefined; foreground: keyof typeof FOREGROUND }

/**
 * Each header band a card paints, per tone and state, with the foreground it
 * chose. The header is the only coloured band left: the "//" line and the
 * footer are ink on paper on every card (ruleset §5), so there is no deep
 * shade to measure any more. The ink banner is measured once per state —
 * it is the same band whatever the tone.
 */
function everyHeader(): Band[] {
  const bands: Band[] = []
  const measure = (name: string, tone: DomainTone, isDown: boolean, fill: 'tone' | 'ink') => {
    const c = resolveCardColors({ tone, isDown, fill })
    bands.push({ name, ground: resolveColor(c.bandColor ?? ''), foreground: c.onBand })
  }
  for (const [base, tone] of everyCardTone()) {
    measure(`${base} solid header`, tone, false, 'tone')
    measure(`${base} damaged header`, tone, true, 'tone')
  }
  const neutral: DomainTone = { domain: 'action', bg: undefined, bgColor: undefined }
  measure('ink banner', neutral, false, 'ink')
  measure('ink banner damaged', neutral, true, 'ink')
  return bands
}

const ratio = (band: Band) => contrastRatio(band.ground ?? PAPER, FOREGROUND[band.foreground])

/**
 * What a header owes is set by its TITLE SIZE, not by its band (WCAG 1.4.3):
 * large text — 24px, or 18.66px (14pt) bold — owes 3:1, anything smaller
 * 4.5:1. The title is set extrabold (`entity/parts/Head`), so the bold
 * threshold is the one that applies.
 *
 * Every tone can render at every size and depth, so each band owes what the
 * SMALLEST title it can carry owes: a small card's 17px title (and every
 * nested title below it, down to the 11px floor) is under 18.66px, so every
 * band owes 4.5:1. There is no per-band exemption, for a tone whose titles
 * are large at most sizes (TL3, Nanite) or any other.
 */
const LARGE_TEXT_PX = 24
const LARGE_BOLD_TEXT_PX = 18.66
const TITLE_WEIGHT = weight.extrabold

/** A rung in px at the browser's default 16px root (the ladder is rem). */
const px = (size: string): number => {
  const m = size.match(/^([\d.]+)(px|rem)$/)
  if (!m) throw new Error(`not a px or rem size: ${size}`)
  return m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
}

/** The ratio WCAG 1.4.3 asks of a title set at this `fontSize`. */
function owedByTitle(fontSizePx: string): number {
  const size = px(fontSizePx)
  const large = size >= LARGE_TEXT_PX || (TITLE_WEIGHT >= weight.bold && size >= LARGE_BOLD_TEXT_PX)
  return large ? 3 : 4.5
}

describe('card band contrast', () => {
  const header = everyHeader()

  test('the guard found the palette', () => {
    // A resolver that stopped reading the dataset would pass everything below.
    expect(header.length).toBeGreaterThan(20)
  })

  test('every band resolves — none falls back to a guess', () => {
    const unresolved = header.filter(b => !b.ground).map(b => b.name)
    expect(unresolved).toEqual([])
  })

  test('each band prints in whichever of ink and paper contrasts more', () => {
    const wrong = header
      .filter(b => {
        const other = b.foreground === 'ink' ? PAPER : INK
        return contrastRatio(b.ground ?? PAPER, other) > ratio(b)
      })
      .map(b => b.name)
    expect(wrong).toEqual([])
  })

  test('the ink banner carries paper text far past 4.5:1', () => {
    const banner = header.find(b => b.name === 'ink banner')
    expect(banner?.foreground).toBe('paper')
    expect(banner ? ratio(banner) : 0).toBeGreaterThan(10)
  })

  // E17: the chips sit on the band. A chip's two cells are ink and paper
  // plates, text on each the other (4.5:1 by construction); on the ink banner
  // its ink cell has no edge of its own, so on an ink ground (the frame's
  // `data-ground`, chrome K1) every cell keeps a paper rule, and that rule owes
  // 3:1 against the band (WCAG 1.4.11).
  test('a chip on the ink banner keeps a paper rule that clears 3:1 against it', () => {
    const css = readPackageStylesheet().replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\[data-ground='ink'\] \.su-stat-cell\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('border-color: var(--color-paper)')
    expect(contrastRatio(INK, PAPER)).toBeGreaterThanOrEqual(TEXT_CONTRAST)
    for (const name of ['ink banner', 'ink banner damaged']) {
      const banner = header.find(b => b.name === name)
      expect(banner?.ground).toBeDefined()
      expect(contrastRatio(banner?.ground ?? PAPER, PAPER)).toBeGreaterThanOrEqual(3)
    }
  })

  test('a small card’s title is under the large-text threshold, so owes 4.5:1', () => {
    expect(px(fontSize.readout)).toBeLessThan(LARGE_BOLD_TEXT_PX)
    expect(owedByTitle(fontSize.readout)).toBe(4.5)
    expect(owedByTitle(fontSize.displayLg)).toBe(3)
  })

  test('header text clears what the smallest title owes on every band', () => {
    const owed = owedByTitle(fontSize.badge)
    const short = header
      .filter(b => ratio(b) < owed)
      .map(b => `${b.name}: ${ratio(b).toFixed(2)} < ${owed}`)
    expect(short).toEqual([])
  })
})

/**
 * Ink on colour (ruleset §3.8: a paper page, legible bands).
 *
 * The brand refresh moved text on an ontology fill from paper to ink, and gave
 * the two bands that carry paper text values that can: pilot and mech fail
 * paper (2.4 and 3.0:1) and pass ink; crawler pink passes neither, so a crawler
 * band carrying paper text is `crawlerBand`; the Denizens navy carries paper.
 * Each pair is asserted at WCAG 1.4.3's 4.5:1 for body text — these bands
 * carry small caps, not only large titles — and `foregroundOn`, which every
 * card band reads, must pick the same foreground the ruleset names.
 */
describe('ink on colour — the refresh pairs', () => {
  const PAIRS = [
    { band: 'pilot', ground: color.pilot, text: 'ink' },
    { band: 'mech', ground: color.mech, text: 'ink' },
    { band: 'crawlerBand', ground: color.crawlerBand, text: 'paper' },
    { band: 'denizenBand', ground: color.denizenBand, text: 'paper' },
    // The Denizens chapter band.
    { band: 'adversary', ground: color.adversary, text: 'paper' },
    // The Avatar fallback initial sits on pilot (Avatar.tsx).
    { band: 'avatar', ground: color.pilot, text: 'ink' },
    // The ability tiers' Compact banners and tree tracks: Advanced and Hybrid
    // rust, as a Hybrid Class's band; Core is pilot, Legendary the crawler band
    // (above).
    { band: 'tierHybrid', ground: color.tierHybrid, text: 'paper' },
    // The Heat guide's band.
    { band: 'heat', ground: color.heat, text: 'paper' },
    // The SRD home's Discord button (`.su-front__discord`).
    { band: 'discord', ground: color.discord, text: 'paper' }
  ] as const

  for (const { band, ground, text } of PAIRS) {
    test(`${text} on ${band} clears 4.5:1, and is the foreground the band picks`, () => {
      const fg = text === 'ink' ? INK : PAPER
      expect(contrastRatio(opaque(ground), fg)).toBeGreaterThanOrEqual(4.5)
      expect(foregroundOn(ground)).toBe(text)
    })
  }

  test('crawler pink carries neither foreground at 4.5:1 — hence the band', () => {
    // The reason `crawlerBand` exists. If a re-tone ever lets pink carry text,
    // the band is redundant and this says so.
    expect(contrastRatio(opaque(color.crawler), INK)).toBeLessThan(4.5)
    expect(contrastRatio(opaque(color.crawler), PAPER)).toBeLessThan(4.5)
  })

  test('a crawler header paints the crawler band and prints paper on it', () => {
    const crawler: DomainTone = {
      domain: 'crawler',
      bg: 'var(--color-crawler)',
      bgColor: undefined
    }
    const c = resolveCardColors({ tone: crawler, isDown: false, fill: 'tone' })
    expect(c.bandColor).toBe('var(--color-crawler-band)')
    expect(c.onBand).toBe('paper')
    expect(onTone('var(--color-crawler)')).toBe('paper')
    expect(contrastRatio(opaque(color.crawlerBand), PAPER)).toBeGreaterThanOrEqual(4.5)
  })

  test('muted text clears 4.5:1 on paper and on every page ground', () => {
    for (const ground of [color.paper, color.wkBg, color.wkBg2, color.bandCream]) {
      expect(contrastRatio(opaque(color.wkMuted), opaque(ground))).toBeGreaterThanOrEqual(4.5)
    }
  })

  test('the page ground is a paper one step below the card paper', () => {
    // The ground is the book's off-white page, not a tone. A card
    // still reads as a panel on it — the step stays above 1.1:1 — but a
    // ground dark enough to read as a colour would be a band, not a page.
    const step = contrastRatio(opaque(color.paper), opaque(color.wkBg))
    expect(step).toBeGreaterThan(1.1)
    expect(step).toBeLessThan(1.25)
  })
})

/**
 * Roll-table bands in the surface tone (`RollTableInstrument`).
 *
 * Every other row of a roll table wears its surface's band: a quarter of the
 * tone into paper (`rollBandColor`), cream where the surface has none. The
 * rows print ink at body size, so each band a surface can pass owes 4.5:1:
 * every chapter band (the SRD's roll-table pages), the guides' rules blue (a
 * guide step's table) and every tech-level band a show page can wear.
 */
describe('roll-table bands in the surface tone', () => {
  const guideTones = SalvageUnionReference.Guides.all().flatMap(guide => {
    const tone = entityGuideToneColor(guide as RefMetaEntity)
    return tone ? [tone] : []
  })
  const techLevels = ['1', '2', '3', '4', '5', '6', 'b', 'n'].map(tl => `var(--color-tl-${tl})`)
  const tones = [...new Set([...Object.values(CHAPTER_BAND_COLOR), ...guideTones, ...techLevels])]

  test('the guard found the guide tones', () => {
    expect(guideTones.length).toBeGreaterThan(0)
  })

  test('a surface without a tone bands in cream', () => {
    expect(rollBandColor(undefined)).toBe('var(--color-band-cream)')
    expect(contrastRatio(opaque(color.bandCream), INK)).toBeGreaterThanOrEqual(4.5)
  })

  for (const tone of tones) {
    test(`ink clears 4.5:1 on the band ${tone} paints`, () => {
      expect(contrastRatio(opaque(rollBandColor(tone)), INK)).toBeGreaterThanOrEqual(4.5)
    })
  }
})

/**
 * Poster text on the sheet tones.
 *
 * The wizard banner and the mode chooser's h1 print on a sheet's tone, and
 * printed paper there: 2.4:1 on pilot, under even the 3:1 large-text floor,
 * while ink measured 4.17:1 on crawler pink.
 * They now read `--tone-band` / `--on-tone-band`, which each `.su-sheet--*` rule
 * in `styles/theme.css` sets. The rules are read off the stylesheet, so this
 * holds them to the `onTone` rule — the band `textBand` paints, the
 * foreground `onTone` picks — and to 4.5:1, as small text may print there.
 */
describe('poster text on the sheet tones', () => {
  const css = readFileSync(join(import.meta.dir, '../../styles/theme.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    ''
  )
  const sheet = (kind: string) => {
    // Its own rule, not the shared `.su-sheet--pilot, .su-sheet--mech, .su-sheet--crawler`
    // one: the own rule is the one that sets `--tone-default`.
    const body =
      [...css.matchAll(new RegExp(`\\.su-sheet--${kind}\\s*\\{([^}]*)\\}`, 'g'))]
        .map(m => m[1] ?? '')
        .find(b => /(?:^|[;\s])--tone-default:/.test(b)) ?? ''
    const decl = (prop: string) =>
      body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`))?.[1]?.trim()
    const tone = decl('--tone-default') ?? ''
    // `--tone-band` may name the sheet's own tone; read it as the default.
    const band = decl('--tone-band')?.replace('var(--tone)', tone)
    return { tone, band, text: decl('--on-tone-band') }
  }

  for (const kind of ['pilot', 'mech', 'crawler', 'npc', 'encounter']) {
    test(`the ${kind} sheet's poster text follows onTone and clears 4.5:1`, () => {
      const { tone, band, text } = sheet(kind)
      expect(resolveColor(tone)).toBeDefined()
      const ground = band ? resolveColor(band) : undefined
      const fg = text ? resolveColor(text) : undefined
      expect(ground).toEqual(resolveColor(textBand(tone) ?? ''))
      expect(fg).toEqual(FOREGROUND[onTone(tone)])
      if (!ground || !fg) return
      expect(contrastRatio(ground, fg)).toBeGreaterThanOrEqual(4.5)
    })
  }

  test('paper on the bare pilot tone fails even the large-text floor — the bug', () => {
    expect(contrastRatio(opaque(color.sheetPilot), PAPER)).toBeLessThan(3)
  })
})

describe('resolveColorOver', () => {
  const WHITE: Rgb = [255, 255, 255]

  test('composites a translucent colour over its ground by its alpha', () => {
    expect(resolveColorOver('rgb(0 0 0 / 0.5)', WHITE)).toEqual([127.5, 127.5, 127.5])
    expect(resolveColorOver('rgb(0 0 0 / 25%)', WHITE)).toEqual([191.25, 191.25, 191.25])
    expect(resolveColorOver('rgb(0 0 0/1)', WHITE)).toEqual([0, 0, 0])
  })

  test('reads a translucent token through its variable', () => {
    const [r, g, b] = INK
    const [pr, pg, pb] = PAPER
    expect(resolveColorOver('var(--color-ink-50)', PAPER)).toEqual([
      (r + pr) / 2,
      (g + pg) / 2,
      (b + pb) / 2
    ])
  })

  test('an opaque colour paints itself, whatever the ground', () => {
    expect(resolveColorOver('var(--color-ink)', WHITE)).toEqual(INK)
    expect(resolveColorOver('#ff8000', [0, 0, 0])).toEqual([255, 128, 0])
  })

  test('refuses what it does not model', () => {
    expect(resolveColorOver('var(--color-not-a-token)', WHITE)).toBeUndefined()
    expect(resolveColorOver('red', WHITE)).toBeUndefined()
    expect(resolveColorOver('color-mix(in srgb, black 20%, transparent)', WHITE)).toBeUndefined()
  })

  test('rejects a long run of spaces without backtracking (CodeQL js/polynomial-redos)', () => {
    const start = performance.now()
    expect(resolveColorOver(`rgb(1\t1\t1 /${' '.repeat(100_000)}`, WHITE)).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(500)
  })
})

/**
 * Muted text over the known light grounds.
 *
 * The ink alpha rungs are translucent, so `resolveColor` refuses them and the
 * guard above never saw them: `ink-50` text on band-cream composites to
 * 3.04–3.14:1. Composited over each ground a page paints — card
 * paper, the workshop grounds, and the band-cream of Play's
 * columns — the rung that reads muted is measured, not assumed.
 */
describe('muted text, composited over the known grounds', () => {
  const GROUNDS = {
    paper: color.paper,
    wkBg: color.wkBg,
    wkBg2: color.wkBg2,
    bandCream: color.bandCream
  } as const

  const over = (fg: string, ground: string): number => {
    const bg = opaque(ground)
    const painted = resolveColorOver(fg, bg)
    if (!painted) throw new Error(`cannot composite ${fg}`)
    return contrastRatio(painted, bg)
  }

  for (const [name, ground] of Object.entries(GROUNDS)) {
    test(`wk-muted and ink-75 clear 4.5:1 on ${name}; ink-50 does not`, () => {
      expect(over('var(--color-wk-muted)', ground)).toBeGreaterThanOrEqual(4.5)
      expect(over('var(--color-ink-75)', ground)).toBeGreaterThanOrEqual(4.5)
      // Why ink-50 is a hairline and ghost rung, never a text colour.
      expect(over('var(--color-ink-50)', ground)).toBeLessThan(4.5)
    })
  }
})

/**
 * Badge tone contrast.
 *
 * Each `.su-badge--tone-*` rule in `styles/index.css` sets the fill and the
 * text a tone chip prints. The text is `--text-badge` (11px), far under
 * WCAG's large-text sizes, so every tone owes 4.5:1. The rules are read off
 * the stylesheet, not restated here, so a re-tone or a new tone is measured
 * the day it lands. Ok and warn printed paper at 3.72:1 and 3.31:1 — on the
 * Damaged badge players act on — until they took ink.
 */
describe('badge tone contrast', () => {
  const css = readPackageStylesheet().replace(/\/\*[\s\S]*?\*\//g, '')
  const tones = [...css.matchAll(/\.su-badge--tone-([a-z-]+)\s*\{([^}]*)\}/g)].map(
    ([, tone, body]) => {
      const decl = (prop: string) =>
        (body ?? '').match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`))?.[1]?.trim()
      return { tone: tone ?? '', fill: decl('background-color'), text: decl('color') }
    }
  )

  test('the guard found every tone', () => {
    expect(tones.map(t => t.tone).sort()).toEqual(
      ['bad', 'crawler', 'game', 'mech', 'ok', 'pilot', 'warn'].sort()
    )
  })

  test('badge text is under the large-text threshold, so owes 4.5:1', () => {
    expect(px(fontSize.badge)).toBeLessThan(LARGE_BOLD_TEXT_PX)
  })

  for (const tone of ['bad', 'crawler', 'game', 'mech', 'ok', 'pilot', 'warn']) {
    test(`the ${tone} badge's text clears 4.5:1 on its fill`, () => {
      const rule = tones.find(t => t.tone === tone)
      const fill = rule?.fill ? resolveColor(rule.fill) : undefined
      const text = rule?.text ? resolveColor(rule.text) : undefined
      expect(fill).toBeDefined()
      expect(text).toBeDefined()
      if (!fill || !text) return
      expect(contrastRatio(fill, text)).toBeGreaterThanOrEqual(TEXT_CONTRAST)
    })
  }
})

describe('both looks: what is printed on the grounds and the stamps reads', () => {
  const LOOKS = { light: color, dark: { ...color, ...darkColor } } as const
  const GROUNDS = ['surface', 'wkBg', 'bandCream'] as const
  const PRINT = ['ink', 'ink2', 'ink85', 'ink75', 'wkMuted', 'rustInk', 'badInk'] as const

  test.each(Object.entries(LOOKS))('%s: text on every ground', (_look, tokens) => {
    const under: string[] = []
    for (const ground of GROUNDS) {
      const back = opaque(tokens[ground])
      for (const print of PRINT) {
        const ratio = contrastRatio(resolveColorOver(tokens[print], back) ?? back, back)
        if (ratio < TEXT_CONTRAST) under.push(`${print} on ${ground}: ${ratio.toFixed(2)}`)
      }
    }
    expect(under).toEqual([])
  })

  // `--su-sub-head-share` (theme.css): a sub-table's head, the kind's colour mixed into the surface.
  test.each([
    ['light', 55],
    ['dark', 40]
  ] as const)('%s: ink on a sub-table head of each band’s colour', (look, share) => {
    const tokens = LOOKS[look]
    const css = readFileSync(join(import.meta.dir, '../../styles/theme.css'), 'utf8')
    expect(css).toContain(`--su-sub-head-share: ${share}%;`)
    const under: string[] = []
    for (const kind of ['wkLine', 'pilot', 'mech', 'tl1', 'crawler', 'crawlerBand'] as const) {
      const head = opaque(`color-mix(in srgb, ${color[kind]} ${share}%, ${tokens.surface})`)
      const ratio = contrastRatio(opaque(tokens.ink), head)
      if (ratio < TEXT_CONTRAST) under.push(`${kind}: ${ratio.toFixed(2)}`)
    }
    expect(under).toEqual([])
  })

  test.each(Object.entries(LOOKS))('%s: the deep tones, as text on a surface', (_look, tokens) => {
    for (const deep of [
      tokens.sheetPilotDeep,
      tokens.sheetMechDeep,
      tokens.sheetCrawlerDeep,
      tokens.adversaryInk
    ])
      expect(contrastRatio(opaque(deep), opaque(tokens.surface))).toBeGreaterThanOrEqual(
        TEXT_CONTRAST
      )
  })

  test.each(Object.entries(LOOKS))('%s: paper on a stamp', (_look, tokens) => {
    for (const fill of [tokens.stamp, tokens.stampHi])
      expect(contrastRatio(PAPER, opaque(fill))).toBeGreaterThanOrEqual(TEXT_CONTRAST)
  })

  test.each(Object.entries(LOOKS))('%s: what is chosen stands out, and reads', (_look, tokens) => {
    expect(contrastRatio(opaque(tokens.onPicked), opaque(tokens.picked))).toBeGreaterThanOrEqual(
      TEXT_CONTRAST
    )
    for (const ground of [tokens.surface, tokens.wkBg, tokens.bandCream])
      expect(contrastRatio(opaque(tokens.picked), opaque(ground))).toBeGreaterThanOrEqual(3)
  })

  // A toast's icon and a wizard's finished step, on the ink block.
  test.each(Object.entries(LOOKS))('%s: green and orange on a stamp', (_look, tokens) => {
    expect(contrastRatio(opaque(tokens.statusOk), opaque(tokens.stamp))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(opaque(tokens.pilot), opaque(tokens.stamp))).toBeGreaterThanOrEqual(
      TEXT_CONTRAST
    )
  })
})
