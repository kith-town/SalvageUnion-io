/** Which trees a class leaves open, and the Core class a Hybrid came from (Core Book p.224). */

import { describe, expect, test } from 'bun:test'
import { nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import { hybridOrigin, inClosedTree, openTrees } from '../classTrees'

const inTree = (tree: string) =>
  SalvageUnionReference.Abilities.all()
    .filter(a => a.tree === tree)
    .map(a => nameToSlug(a.name))

describe('openTrees', () => {
  test('a Hybrid learns from the two trees it borrows, its own and its Legendary', () => {
    expect([...(openTrees('Fabricator') ?? [])].sort()).toEqual([
      'Electronics',
      'Fabricator',
      'Forging',
      'Legendary Fabricator'
    ])
  })

  test('the class is found by its slug, its name or its id', () => {
    const id = SalvageUnionReference.Classes.getByName('Engineer')?.id
    const byName = openTrees('Engineer')
    expect(byName?.size).toBeGreaterThan(0)
    expect(openTrees('engineer')).toEqual(byName)
    expect(openTrees(id)).toEqual(byName)
    expect(openTrees('no-such-class')).toBeNull()
  })

  test("another class's tree is closed, whatever the pilot learned there", () => {
    const augmentation = inTree('Augmentation')[0] ?? ''
    expect(inClosedTree('engineer', augmentation)).toBe(true)
    expect(inClosedTree('hacker', augmentation)).toBe(false)
    // No class named: nothing is closed on a guess.
    expect(inClosedTree('', augmentation)).toBe(false)
  })
})

describe('hybridOrigin', () => {
  test('the recorded Core class wins', () => {
    expect(hybridOrigin({ classRef: 'ranger', originClassRef: 'scout', abilities: [] })).toBe(
      'Scout'
    )
  })

  test('an ability only one parent teaches settles it', () => {
    const recon = inTree('Recon')
    expect(hybridOrigin({ classRef: 'Ranger', abilities: recon })).toBe('Scout')
  })

  test('nothing learned, or only the trees both paths end in, settles nothing', () => {
    expect(hybridOrigin({ classRef: 'Ranger', abilities: [] })).toBeUndefined()
    expect(hybridOrigin({ classRef: 'Ranger', abilities: inTree('Sniper') })).toBeUndefined()
    const both = [...inTree('Recon'), ...inTree('Tactical Warfare')]
    expect(hybridOrigin({ classRef: 'Ranger', abilities: both })).toBeUndefined()
  })

  test('a Core class came from nowhere', () => {
    expect(hybridOrigin({ classRef: 'Scout', abilities: inTree('Recon') })).toBeUndefined()
  })
})
