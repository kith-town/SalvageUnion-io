/**
 * The build-time search index carries a row for a rule the dataset names in
 * no entry of its own (r2 H7): Training Points, found by its name or "tp",
 * opening the guide step that tells it.
 */
import { describe, expect, test } from 'bun:test'
import { nameToSlug, SalvageUnionReference, suggestSearchQuery } from 'salvageunion-reference'
import { aboveFloor, searchCompactIndex } from '../searchCompactIndex'
import { buildSearchIndexEntries } from '../searchIndexBuild'

const index = buildSearchIndexEntries()

describe('the search index’s rule rows', () => {
  test('"tp" and "training points" find Training Points first', () => {
    for (const query of ['tp', 'training points', 'Training Points']) {
      const [first] = searchCompactIndex(index, { query, limit: 5 })
      expect(first?.entityName).toBe('Training Points')
      expect(first?.pattern?.kind).toBe('Rule · Crawler Downtime')
    }
  })

  test('the row opens a step its guide’s page really has', () => {
    const row = index.find(entry => entry.rule && entry.name === 'Training Points')
    const guide = SalvageUnionReference.Guides.getByName('Crawler Downtime')
    const anchors = (guide?.steps ?? []).map(step => nameToSlug(step.name))
    const [page, anchor] = (row?.pattern?.href ?? '').split('#')
    expect(page).toBe('/guides/crawler-downtime/')
    expect(anchors).toContain(anchor as string)
    // One step of that name: the anchor is not numbered (`guideAnchors`).
    expect(anchors.filter(candidate => candidate === anchor)).toHaveLength(1)
  })

  test('a full question finds rules where it found nothing', () => {
    const names = searchCompactIndex(index, {
      query: 'what happens when my mech hits 0 sp',
      limit: 10
    }).map(result => result.entityName)
    expect(names).toContain('Mech Damage')
  })
})

describe('search forgives a slip and knows what players say (r3 D1, D2)', () => {
  const first = (query: string) => searchCompactIndex(index, { query, limit: 10 })[0]?.entityName
  const top = (query: string, count: number) =>
    searchCompactIndex(index, { query, limit: count }).map(result => result.entityName)

  test('swapped neighbours and a dropped double letter find the name', () => {
    expect(first('exlposive')).toBe('Explosive')
    expect(first('hackre')).toBe('Hacker')
    // "sheet" holds "heet": the name one slip away still leads the prose.
    expect(first('heet')).toBe('Heat')
  })

  test('a range band as players say it leads with its distance page', () => {
    expect(first('long range')).toBe('Long')
    expect(first('close range')).toBe('Close')
    expect(first('medium range')).toBe('Medium')
    expect(top('range bands', 5).sort()).toEqual(['Close', 'Far', 'Long', 'Medium', 'Range'])
  })

  test('a question players ask leads with the rule it is about', () => {
    expect(first('who goes first')).toBe('Group Initiative')
    expect(top('can I shoot twice', 2).sort()).toEqual(['Multi-attack', 'Turn action'])
    expect(first('my mech hits 0 SP')).toBe('Mech Damage')
    expect(first('what happens when my mech hits 0 sp')).toBe('Mech Damage')
  })

  test('the words players say lead with the rule they mean', () => {
    for (const query of ['dice', 'what do I roll', 'how do I roll'])
      expect(first(query)).toBe('Core Mechanic')
    for (const query of ['heal', 'how to heal']) expect(first(query)).toBe('Pilot Damage')
    // One that names a Mech or the crawler leads with that rule, beside the Pilot's own.
    for (const query of [
      'how do I heal my mech',
      'how do I heal my mech.',
      'heal my damaged mech',
      'how do mechs heal',
      'how do I heal my mech’s damage',
      'how do I heal a mech pilot',
      'how do I heal if my mech explodes'
    ])
      expect(top(query, 2).sort()).toEqual(['Mech Damage', 'Pilot Damage'])
    for (const query of ['what dice do I roll to attack', 'how do I roll for damage'])
      expect(top(query, 3)).toContain('Core Mechanic')
    expect(top('fixing my mech', 2)).toContain('Mech Damage')
    // As the dropdown shows them: the Repair ability names the query, and the rule stays beside it.
    const shown = (query: string) =>
      aboveFloor(searchCompactIndex(index, { query })).map(result => result.entityName)
    for (const query of ['repair my mech', 'how do I repair my mech'])
      expect(shown(query).slice(0, 3)).toContain('Mech Damage')
    // A roll asked about by name leads how a roll is made.
    expect(first('how do I roll for initiative')).toBe('Group Initiative')
    expect(first('how do I roll for morale')).toBe('Morale')
    expect(shown('Upgrading your Union Crawler')).toEqual(['Upgrading your Union Crawler'])
    // Something else in the sentence is not what is healed, levelled up or upgraded.
    for (const query of [
      'how do I heal in the crawler',
      'can my drone heal me',
      'how do I heal inside the crawler',
      'how do I heal before my drone is destroyed',
      'how do I heal while my crawler moves',
      'how do I heal my pilot on the crawler',
      'how do I heal my pilot after my drone is destroyed'
    ])
      expect(first(query)).toBe('Pilot Damage')
    // Downtime is when, not what: the rule it names, and no crawler to upgrade.
    expect(first('how do I heal during crawler downtime')).toBe('Crawler Downtime')
    expect(shown('how do I level up during crawler downtime')).toEqual(['Crawler Downtime'])
    expect(top('how do I level up my mech pilot', 2)).toContain('Training Points')
    for (const query of [
      'how do I upgrade my mech at our crawler',
      'what tech level can my mech upgrade to on our crawler'
    ])
      expect(top(query, 3)).not.toContain('Upgrading your Union Crawler')
    for (const query of [
      'how do I repair my crawler after my mech is destroyed',
      'how do I fix my drone while my mech explodes'
    ])
      expect(top(query, 3)).not.toContain('Mech Damage')
    // The Pilot's words said of something else.
    for (const query of [
      'how do I heal my crawler',
      'how do I heal my drone',
      'how do drones heal',
      'how can my crawler be healed',
      'can drones be healed'
    ])
      expect(top(query, 3)).not.toContain('Pilot Damage')
    for (const query of [
      'how do I level up my mech',
      'level up my crawler bay',
      'what tech level do I need to level up my mech'
    ])
      expect(top(query, 2)).not.toContain('Training Points')
    expect(first('how do I upgrade my crawler’s mech bay')).toBe('Upgrading your Union Crawler')
    // A table printed in an entry never leads the entry.
    expect(
      searchCompactIndex(index, { query: 'how do I roll for a firewall' }).find(
        result => result.entityName === 'Firewall'
      )?.schemaName
    ).not.toBe('roll-tables')
    expect(first('level up my crawler')).toBe('Upgrading your Union Crawler')
    expect(first('how do I heal after a fight')).toBe('Pilot Damage')
    expect(top('how do I level up our crawler', 3)).toContain('Upgrading your Union Crawler')
    expect(first('what tech level is my crawler')).not.toBe('Upgrading your Union Crawler')
    expect(top('what happens when my mech overheats', 2).sort()).toEqual(['Heat Check', 'Overheat'])
    expect(top('level up', 2)).toEqual(['Training Points', 'Crawler Downtime'])
    // The trait has the name itself; the rule for your own Mech is right under it.
    expect(top('overheat', 2)).toEqual(['Overheat', 'Heat Check'])
  })

  test('every phrase names a page the dataset has', () => {
    for (const entry of index) {
      for (const alias of entry.aliases ?? []) expect(entry.text).toContain(alias)
    }
    // The distance pages themselves, not a rule that mentions them.
    const long = index.find(entry => entry.name === 'Long')
    expect(long?.schemaName).toBe('distances')
    expect(long?.aliases).toContain('long range')
  })
})

describe('search finds the thing named, however it is typed (r4 F1)', () => {
  const names = (query: string) =>
    searchCompactIndex(index, { query, limit: 10 }).map(result => result)

  test('a trait typed with its number, as a weapon prints it', () => {
    for (const [query, trait] of [
      ['hot 3', 'Hot'],
      ['explosive 2', 'Explosive'],
      // As the site's own text prints it (r5 E1).
      ['Hot (3)', 'Hot'],
      ['hot(3)', 'Hot'],
      ['explosive (2)', 'Explosive']
    ] as const) {
      const [first] = names(query)
      expect(first?.entityName).toBe(trait)
      expect(first?.schemaName).toBe('traits')
    }
  })

  test('the name stays first when more words follow', () => {
    for (const [query, name, schema] of [
      ['mule sp', 'Mule', 'chassis'],
      ['railgun damage', 'Railgun', 'systems'],
      ['hacker abilities', 'Hacker', 'classes']
    ] as const) {
      const [first] = names(query)
      expect(first?.entityName).toBe(name)
      expect(first?.schemaName).toBe(schema)
    }
  })

  test("an ability's own roll table ranks under the ability", () => {
    const found = names('hacker').filter(r => r.entityName === 'System and Software Hacker')
    expect(found.map(r => r.schemaName)).toEqual(['abilities', 'roll-tables'])
  })

  test('tables printed inside other entries do not crowd a table under its own heading', () => {
    const found = names('crit injury')
    expect(found[0]?.entityName).toBe('Critical Injury')
    const embedded = new Set(index.filter(entry => entry.embedded).map(entry => entry.id))
    expect(embedded.size).toBeGreaterThan(0)
    expect(found.filter(r => embedded.has(r.entityId)).length).toBeLessThanOrEqual(2)
  })
})

describe('everyday phrasing finds the answer (r8 G1)', () => {
  const dropdown = (query: string) =>
    aboveFloor(searchCompactIndex(index, { query })).map(r => `${r.entityName} (${r.schemaName})`)

  test('a word naming the kind drops out: "engineer class" is the Engineer class', () => {
    expect(dropdown('engineer class')[0]).toBe('Engineer (classes)')
    expect(dropdown('hot trait')[0]).toBe('Hot (traits)')
  })

  test('another form of the word: "grapple" finds the grappling items', () => {
    expect(dropdown('grapple')).toEqual(
      expect.arrayContaining(['Grappling Harpoon (systems)', 'Electro Grappling Hook (equipment)'])
    )
  })

  test('a typo across a split word offers the name: "rail gunn" is Railgun', () => {
    const guess = suggestSearchQuery(
      'rail gunn',
      index.map(entry => entry.name)
    )
    expect(guess).toBe('railgun')
    expect(dropdown(guess ?? '')[0]).toBe('Railgun (systems)')
  })
})

describe('every result says one line of its own', () => {
  test('no row is a bare name', () => {
    const bare = index.filter(entry => !entry.rule && !entry.pattern && !entry.model?.lead)
    expect(bare.map(entry => `${entry.schemaName} ${entry.name}`)).toEqual([])
  })

  test('cut to a line, not the whole rule', () => {
    for (const entry of index) expect((entry.model?.lead ?? '').length).toBeLessThanOrEqual(160)
  })
})
