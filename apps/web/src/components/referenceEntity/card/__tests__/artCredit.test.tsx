/**
 * The line under a Page's art credits the illustrators of the book it is from.
 */
import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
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
})
