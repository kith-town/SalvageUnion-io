import { expect, test } from 'bun:test'
import { buildChapters } from '../chapters'
import { atTheTable, browseTheReference } from '../tableLookups'

test('the usual lookups all name a page the book still has', () => {
  const rows = atTheTable()
  expect(rows.map(row => row.label)).toEqual([
    'The Core Mechanic',
    'Heat',
    'Mech Damage',
    'Tough Choices',
    'Salvaging'
  ])
  for (const row of rows) expect(row.page).toMatch(/^p\.\d+$/)
})

test('Browse lists every chapter, each with what it holds', () => {
  const rows = browseTheReference()
  expect(rows.map(row => row.href)).toEqual(buildChapters().map(chapter => chapter.href))
  for (const row of rows) expect(row.page).toBeTruthy()
})
