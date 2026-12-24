import { describe, expect, test } from 'bun:test'
import { fireEvent, render } from '@testing-library/react'
import { PilotFace } from '../PilotFace'

const img = (host: HTMLElement) => host.querySelector('img')

describe('PilotFace', () => {
  test("a pilot with no photo shows the face in their class's art", () => {
    const { container } = render(<PilotFace photo={undefined} classRef="Engineer" />)
    expect(img(container)?.getAttribute('src')).toEndWith('/cutouts/classes/engineer-440q80.webp')
    expect(img(container)?.style.width).toBe('294.12%')
    expect(img(container)?.alt).toBe('')
  })

  test('their own photo comes first, whole, and a broken one gives way to the art', () => {
    const photo = { kind: 'asset', path: 'someone/portrait.webp' } as const
    const { container } = render(<PilotFace photo={photo} classRef="Engineer" />)
    const own = img(container)
    expect(own?.getAttribute('src')).toEndWith('/someone/portrait-440q80.webp')
    expect(own?.style.objectFit).toBe('cover')
    if (own) fireEvent.error(own)
    expect(img(container)?.getAttribute('src')).toContain('/classes/engineer')
    const art = img(container)
    if (art) fireEvent.error(art)
    expect(img(container)).toBeNull()
  })

  test('a class this browser cannot read draws nothing', () => {
    const { container } = render(<PilotFace photo={undefined} classRef="nobody" />)
    expect(container.innerHTML).toBe('')
  })
})
