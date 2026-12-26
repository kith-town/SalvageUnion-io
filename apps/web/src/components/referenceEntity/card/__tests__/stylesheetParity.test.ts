import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { speckle } from '../../../../design/tokens'
import { readPackageStylesheet } from '../../../../styles/__tests__/packageStylesheet'
import type { CardGrain } from '../cardGrain'
import { grainClass } from '../cardGrain'

/** The grain's SVG, from the `speckle` tokens: what `styles/grain/<grain>.svg` holds. */
function grainSvg(grain: CardGrain): string {
  const layers = speckle.grains[grain]
  const filters = layers
    .map(({ filter }) => {
      const f = speckle.filters[filter]
      return (
        `<filter id='${f.id}' x='0' y='0' width='100%' height='100%'>` +
        `<feTurbulence type='fractalNoise' baseFrequency='${f.baseFrequency}' numOctaves='${f.numOctaves}' seed='${f.seed}' result='n'/>` +
        `<feColorMatrix in='n' type='matrix' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${f.gain} 0 0 0 ${f.threshold}' result='m'/>` +
        `<feComposite in='SourceGraphic' in2='m' operator='in'/>` +
        '</filter>'
      )
    })
    .join('')
  const rects = layers
    .map(
      ({ filter, fill, opacity }) =>
        `<rect width='100%' height='100%' fill='${fill}' opacity='${opacity}' filter='url(#${speckle.filters[filter].id})'/>`
    )
    .join('')
  // Decorative: `aria-hidden` says so (and satisfies the SVG lint on the files).
  return `<svg xmlns='http://www.w3.org/2000/svg' aria-hidden='true' width='100%' height='100%'>${filters}${rects}</svg>`
}

/**
 * Card chrome that a stylesheet class carries but TypeScript defines, held
 * equal (a stylesheet cannot import a constant or call a function):
 *
 * - the grain image: `grainSvg` builds it from the `speckle` tokens, and
 *   `styles/grain/<grain>.svg` holds it for the `.su-grain--*` classes.
 */
const STYLES = join(import.meta.dir, '../../../../styles')
const css = readPackageStylesheet()

describe('card grain', () => {
  for (const grain of ['ink', 'paper'] as const) {
    test(`styles/grain/${grain}.svg is the tokens' ${grain} grain`, () => {
      const file = readFileSync(join(STYLES, 'grain', `${grain}.svg`), 'utf8')
      expect(file.trim()).toBe(grainSvg(grain))
    })

    test(`.${grainClass(grain)} wears styles/grain/${grain}.svg`, () => {
      // One copy of each image, in a custom property the class and a band's
      // cut-out (`cutout.css`) both read.
      expect(css).toMatch(
        new RegExp(`--su-grain-${grain}:\\s*url\\('\\.\\./grain/${grain}\\.svg'\\);`)
      )
      const rule = new RegExp(
        `\\.${grainClass(grain)}\\s*\\{\\s*background-image:\\s*var\\(--su-grain-${grain}\\);\\s*\\}`
      )
      expect(css).toMatch(rule)
    })
  }

  test('no grain, no class', () => {
    expect(grainClass(undefined)).toBeUndefined()
  })
})
