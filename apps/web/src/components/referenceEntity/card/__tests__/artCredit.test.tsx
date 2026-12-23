/**
 * The line under a Page's art credits the illustrators of the book it is from,
 * for every piece the site shows.
 */
import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { BOOK_ILLUSTRATORS } from '../artCredit'
import { ReferenceEntityCard } from '../ReferenceEntityCard'

describe('the art credit', () => {
  test('names the illustrators of the book the art is from', () => {
    const kelpie = SalvageUnionReference.Chassis.getByName('Kelpie')
    if (!kelpie) throw new Error('fixture missing: Kelpie')
    render(<ReferenceEntityCard data={kelpie} presentation="page" />)
    expect(
      screen.getByText(
        'Kelpie. Book illustrated by Peter Lee and Mykell Pledger. Art © Leyline Press'
      )
    ).toBeTruthy()
  })

  test('every book has its illustrators', () => {
    for (const { name } of SalvageUnionReference.Sources.all()) {
      expect([name, BOOK_ILLUSTRATORS[name]]).toEqual([name, expect.any(String)])
    }
  })
})
