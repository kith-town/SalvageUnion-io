/**
 * A CompactIndex says what the entity is in one quiet line under its band, and
 * the entity's lore line while browsing (`lead`): under that, clamped to
 * three lines, the full text in its tooltip.
 */
import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { readPackageStylesheet } from '../../../styles/__tests__/packageStylesheet'
import { Entity } from '../Entity'

const need = <T,>(value: T | undefined, label: string): T => {
  if (value === undefined) throw new Error(`fixture missing: ${label}`)
  return value
}
const mule = () => need(SalvageUnionReference.Chassis.getByName('Mule'), 'mule')
const muleLead = () => need(toEntityModel(mule()).lead, 'mule lead')

/** The quiet line under the band, a fact a part. */
const factsOf = (container: HTMLElement) =>
  (container.querySelector('.su-fact-line')?.textContent ?? '').split(' · ')

const cellsOf = (container: HTMLElement) => {
  const cells = container.querySelector('.su-entity-index__cells')
  if (!(cells instanceof HTMLElement)) throw new Error('no cells')
  return cells
}

describe('CompactIndex lead', () => {
  test('renders the quiet line under the band, then the lore', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    const cells = cellsOf(container)
    expect(cells.firstElementChild?.classList).toContain('su-fact-line')
    expect(cells.lastElementChild?.tagName).toBe('P')
    expect(cells.lastElementChild?.textContent).toBe(muleLead())
    expect(factsOf(container).length).toBeGreaterThan(1)
    expect(container.querySelector('.su-stat-cell')).toBeNull()
  })

  // happy-dom drops `-webkit-box` and `-webkit-line-clamp` from a parsed
  // style, so the clamp is read from the markup React emits.
  test('clamps it to three lines, the full text in the tooltip', () => {
    const html = renderToStaticMarkup(<Entity size="compact" layout="index" entity={mule()} lead />)
    const style = html.match(/<p [^>]*style="([^"]*)"[^>]*title="/)?.[1]
    expect(style).toContain('display:-webkit-box')
    expect(style).toContain('-webkit-box-orient:vertical')
    expect(style).toContain('-webkit-line-clamp:3')
    expect(style).toContain('overflow:hidden')

    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    expect(cellsOf(container).querySelector('p')?.title).toBe(muleLead())
  })

  test('an index tile never Peeks: it links through to the entry', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} lead />)
    expect(container.querySelector('[data-peek]')).toBeNull()
  })

  test('without `lead`, the tile carries no lore line', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    expect(container.querySelector('.su-entity-index__cells p')).toBeNull()
    expect(container.textContent).not.toContain(muleLead())
  })
})

describe('CompactIndex cells', () => {
  test("a hybrid's requirements are in its line", () => {
    const cyborg = need(SalvageUnionReference.Classes.getByName('Cyborg'), 'cyborg')
    const { container } = render(<Entity size="compact" layout="index" entity={cyborg} lead />)
    expect(factsOf(container).join()).toContain('Requires Augmentation or Gladiatorial Combat')
  })
})

describe('CompactIndex art', () => {
  test('an entity with art opens on its art, then the band', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    const frame = container.querySelector('.su-entity-index__frame')
    expect(frame?.firstElementChild?.classList).toContain('su-entity-index__art')
    expect(container.querySelector('.su-entity-index__art img')).not.toBeNull()
    expect(container.querySelector('.su-entity-index--bare')).toBeNull()
  })

  test('an entity without art has no art place: the tile opens on its band', () => {
    const tl = need(SalvageUnionReference.CrawlerTechLevels.all()[2], 'crawler tech level 3')
    const vrTubes = need(SalvageUnionReference.CrawlerBays.getByName('VR Tubes'), 'vr tubes')
    for (const entity of [tl, vrTubes]) {
      const { container } = render(<Entity size="compact" layout="index" entity={entity} />)
      expect(container.querySelector('.su-entity-index__art')).toBeNull()
      const frame = container.querySelector('.su-entity-index__frame')
      expect(frame?.firstElementChild?.classList).toContain('su-entity-index__band')
      expect(container.querySelector('.su-entity-index--bare')).not.toBeNull()
    }
  })

  test("a class's cut-out stands on its tone's wall, line art on the paper", () => {
    const hacker = need(SalvageUnionReference.Classes.getByName('Hacker'), 'hacker')
    const place = (entity: RefMetaEntity) => {
      const { container } = render(<Entity size="compact" layout="index" entity={entity} />)
      const art = container.querySelector('.su-entity-index__art')
      if (!(art instanceof HTMLElement)) throw new Error('no art place')
      return art
    }
    const cut = place(hacker)
    expect(cut.querySelector('img')?.src).toEndWith('/cutouts/classes/hacker-440q80.webp')
    expect(cut.hasAttribute('data-cutout')).toBe(true)
    expect(cut.style.backgroundColor).toContain('--color-wall-')
    expect(place(mule()).hasAttribute('data-cutout')).toBe(false)
  })

  test('measured art sits in a window carrying its ink box', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={mule()} />)
    const window = container.querySelector('.su-entity-index__art > .su-entity-index__window')
    if (!(window instanceof HTMLElement)) throw new Error('no art window')
    expect(window.querySelector('img')).not.toBeNull()
    expect(window.style.getPropertyValue('--su-art-aspect')).toBe('0.9454')
    for (const side of ['left', 'top', 'width', 'height'])
      expect(window.style.getPropertyValue(`--su-index-art-${side}`)).toMatch(/%$/)
  })

  test('the art place is a square, a 2:1 band on a phone, and the window is a box in both', () => {
    const css = readPackageStylesheet().replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/\.su-entity-index__art\s*\{\s*aspect-ratio: 1;/)
    expect(css).not.toMatch(/\.su-entity-index__window\s*\{\s*display: contents;/)
    const phone = css.slice(css.indexOf('.su-entity-index__window {'))
    expect(phone).toMatch(
      /@media not \(width >= 40rem\)\s*\{\s*\.su-entity-index__art\s*\{\s*aspect-ratio: 2 \/ 1;/
    )
  })
})

describe('CompactIndex line for systems and modules', () => {
  const facts = (schema: string, name: string) => {
    const entity = need(SalvageUnionReference.getByNameIn(schema as never, name), name)
    const { container } = render(<Entity size="compact" layout="index" entity={entity as never} />)
    return factsOf(container)
  }

  test('a system says its Tech Level, its slots, its damage and its range, without SV', () => {
    expect(facts('systems', 'Red Laser')).toEqual([
      'Tech 1',
      '3 slots',
      'Damage 3 SP',
      'Close Range'
    ])
  })

  test("a module's salvage value stays off its tile; its cost comes last", () => {
    const line = facts('modules', 'Laser Guidance')
    expect(line.some(fact => fact.endsWith('SV'))).toBe(false)
    expect(line.at(-1)).toBe('3 EP')
  })
})

describe('CompactIndex with no lead to browse by', () => {
  const hamlet = () =>
    need(SalvageUnionReference.CrawlerTechLevels.getByName('Hamlet Crawler'), 'hamlet')

  test('its line says every measure', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={hamlet()} lead />)
    const line = factsOf(container).join(' ')
    for (const word of ['Tech', 'SP', 'Upkeep', 'Upgrade']) expect(line).toContain(word)
  })

  test('without `lead`, its line keeps to its Tech Level and SP', () => {
    const { container } = render(<Entity size="compact" layout="index" entity={hamlet()} />)
    const line = factsOf(container).join(' ')
    expect(line).toContain('20 SP')
    expect(line).not.toContain('Upkeep')
  })
})
