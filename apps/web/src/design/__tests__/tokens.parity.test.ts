import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  borderWidth,
  color,
  darkColor,
  duration,
  ease,
  font,
  fontSize,
  layer,
  radius,
  shadow,
  size,
  space,
  texture,
  tracking,
  weight
} from '../tokens'

/**
 * Token-parity guard — the thing that makes it safe for the scale to exist
 * twice.
 *
 * `styles/theme.css` is the one token set: its `@theme` and `:root` blocks
 * declare every token as a custom property, and `styles/index.css` reads them.
 * `design/tokens.ts` holds the same values as TypeScript, because a style
 * object cannot reach a CSS variable's value and a stylesheet cannot be read by
 * a canvas renderer or a Node script. So the duplication is deliberate — but two
 * hand-maintained copies of one set of numbers is precisely the drift shape the
 * design-token guard exists to catch, and nothing else in the build would
 * notice them diverging. A missing property renders unstyled; a stale one
 * renders the wrong colour. Neither fails typecheck.
 *
 * The mapping is mechanical rather than a hand-written table, because a table
 * is a third copy that can drift too: a TS group maps to its theme.css prefix
 * (`weight` → `--font-weight-`, `borderWidth` → `--bw-`), and a camelCase key
 * maps to its kebab-case name (`inkDeep` → `--color-ink-deep`, `wkBg2` →
 * `--color-wk-bg-2`, `tl1` → `--color-tl-1`). A key that starts with a digit is
 * used verbatim (`space[8]` → `--space-8`).
 *
 * Both directions are asserted. A one-way check would let an orphan custom
 * property — a token deleted from TypeScript but left in the CSS — survive
 * indefinitely.
 */

const CSS_PATH = join(import.meta.dir, '../../styles/theme.css')

/** theme.css prefix → the TS group it mirrors. */
const GROUPS = {
  bw: borderWidth,
  color,
  dur: duration,
  font,
  'font-weight': weight,
  radius,
  shadow,
  size,
  space,
  text: fontSize,
  texture,
  tracking,
  z: layer
} as const satisfies Record<string, Record<string, string | number>>

/** A token that is one value, not a group: its whole custom-property name. */
const SINGLES = { ease } as const satisfies Record<string, string>

/** Longest first, so `--font-weight-bold` is never read as font `weight-bold`. */
const PREFIXES = (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).sort(
  (a, b) => b.length - a.length
)

/**
 * `inkDeep` → `ink-deep`, `wkBg2` → `wk-bg-2`, `tl1` → `tl-1`, `8` → `8`,
 * `2xl` → `2xl`: a separator before each capital, and before a digit run that
 * follows a letter.
 */
function kebab(key: string): string {
  return key
    .replace(/([A-Z])/g, '-$1')
    .replace(/([a-zA-Z])(\d+)/g, '$1-$2')
    .toLowerCase()
}

/**
 * Every token-namespaced custom property theme.css declares, comments stripped,
 * keyed by its name without the leading `--`, its value's whitespace collapsed
 * (Biome wraps a long one, the font stacks, over lines). Sub-properties such as
 * `--text-xs--line-height` and the `--animate-*` bindings are not tokens.
 */
function readDeclarations(): Map<string, string> {
  const css = readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const out = new Map<string, string>()
  for (const m of css.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = m
    if (!name || !value || name.includes('--')) continue
    if (!PREFIXES.some(p => name.startsWith(`${p}-`)) && !(name in SINGLES)) continue
    // A token's value is its base declaration; a later one is a media override.
    if (out.has(name)) continue
    out.set(name, value.trim().replace(/\s+/g, ' '))
  }
  return out
}

/** The faces' stacks, which Astro's Fonts API declares (`astro/build/fonts.ts`). */
const ASTRO_FONTS = new Set(['font-barlow', 'font-barlow-cond'])

/** Follow `var(--x)` aliases to the literal they point at. */
function resolve(value: string, declarations: Map<string, string>, depth = 0): string {
  const alias = value.match(/^var\(--([a-z0-9-]+)\)$/)
  if (!alias?.[1] || ASTRO_FONTS.has(alias[1])) return value
  if (depth > 8) throw new Error(`custom-property alias cycle at --${alias[1]}`)
  const target = declarations.get(alias[1])
  if (target === undefined) throw new Error(`--${alias[1]} referenced but never defined`)
  return resolve(target, declarations, depth + 1)
}

const declarations = readDeclarations()

/** Every token, flattened to the custom-property name it must be declared as. */
const expected = new Map<string, string>()
for (const prefix of PREFIXES) {
  for (const [key, value] of Object.entries(GROUPS[prefix])) {
    expected.set(`${prefix}-${kebab(key)}`, String(value))
  }
}
for (const [name, value] of Object.entries(SINGLES)) expected.set(name, value)

describe('design token parity', () => {
  test('the guard actually parsed the stylesheet', () => {
    // A moved file or a reshaped block would otherwise make every assertion
    // below pass vacuously.
    expect(declarations.size).toBeGreaterThan(80)
    expect(expected.size).toBeGreaterThan(80)
  })

  test('every token is declared in theme.css with the same value', () => {
    const mismatches: string[] = []
    for (const [name, value] of expected) {
      const declared = declarations.get(name)
      if (declared === undefined) {
        mismatches.push(`--${name} is missing from styles/theme.css`)
        continue
      }
      const resolved = resolve(declared, declarations)
      if (resolved !== value) {
        mismatches.push(`--${name}: css has "${resolved}", tokens.ts has "${value}"`)
      }
    }
    expect(
      mismatches,
      'design/tokens.ts and styles/theme.css have drifted — edit both, never one'
    ).toEqual([])
  })

  test('no token-namespaced custom property outlives the token it came from', () => {
    const orphans = [...declarations.keys()]
      .filter(name => !expected.has(name))
      .map(name => `--${name} is declared in styles/theme.css but is not a token`)
    expect(orphans, 'delete the property, or add the token it belongs to').toEqual([])
  })

  test('the dark look declares what `darkColor` holds, on a screen only', () => {
    const css = readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const block = css.match(/@media screen \{\s*:root\[data-theme='dark'\] \{([^}]*)\}/)?.[1]
    const declared = Object.fromEntries(
      [...(block ?? '').matchAll(/--(color-[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2]])
    )
    expect(declared).toEqual(
      Object.fromEntries(
        Object.entries(darkColor).map(([key, value]) => [`color-${kebab(key)}`, value])
      )
    )
    expect(block).toContain('color-scheme: dark;')
  })

  // Ruleset §4.8: the ladder is in rem, so a reader's own text size (the
  // browser's setting, the OS text scale through `<meta name="text-scale">`)
  // scales every rung; a px rung would stay put. 16px is the browser default.
  test('every rung of the type ladder is rem, at or over the 12px floor', () => {
    const off = Object.entries(fontSize).filter(
      ([, value]) => !/^\d*\.?\d+rem$/.test(value) || Number.parseFloat(value) * 16 < 12
    )
    expect(off, 'write the rung in rem: its px at the default 16px, divided by 16').toEqual([])
  })
})
