import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { buttonVariants } from '../../atoms/buttonVariants'
import { DISABLED } from '../../atoms/interaction'
import type { ReferenceEntityControl } from '../../referenceEntity/referenceEntityControlTypes'
import { controlChips } from '../ControlButtons'

function makeControl(overrides: Partial<ReferenceEntityControl> = {}): ReferenceEntityControl {
  return {
    key: 'test',
    label: 'Test',
    onClick: () => {},
    ariaLabel: 'Test action',
    ...overrides
  }
}

/** The class Button's recipe emits for one variant. */
const variantClass = (variant: 'default' | 'primary' | 'ink') =>
  buttonVariants({ variant })
    .split(' ')
    .find(c => c.startsWith('su-btn--')) as string

describe('controlChips', () => {
  test('renders a button for each control', () => {
    const controls = [
      makeControl({ key: 'a', ariaLabel: 'Action A', label: 'A' }),
      makeControl({ key: 'b', ariaLabel: 'Action B', label: 'B' })
    ]
    render(controlChips(controls))
    expect(screen.getByLabelText('Action A')).toBeTruthy()
    expect(screen.getByLabelText('Action B')).toBeTruthy()
  })

  test('a worded control is the Mini Button, ink by default', () => {
    render(controlChips([makeControl()]))
    const button = screen.getByRole('button', { name: 'Test action' })
    expect(button.className).toContain('su-btn--mini')
    expect(button.className).toContain(variantClass('ink'))
    expect(button.textContent).toBe('Test')
  })

  test('a danger worded control fills ink, never a state colour (§3.1)', () => {
    render(controlChips([makeControl({ variant: 'danger' })]))
    expect(screen.getByRole('button').className).toContain(variantClass('ink'))
  })

  test('a ghost worded control is the paper button', () => {
    render(controlChips([makeControl({ variant: 'ghost' })]))
    expect(screen.getByRole('button').className).toContain(variantClass('default'))
  })

  test('a link control is a Mini Button href', () => {
    render(
      controlChips([{ key: 'go', label: 'Open', ariaLabel: 'Open the chassis', href: '/chassis/' }])
    )
    const link = screen.getByRole('link', { name: 'Open the chassis' })
    expect(link.getAttribute('href')).toBe('/chassis/')
    expect(link.className).toContain('su-btn--mini')
    expect(link.textContent).toBe('Open')
    expect(link.getAttribute('style')).toBeNull()
  })
  test('fires onClick with stopPropagation', () => {
    let parentClicked = false
    const handleClick = mock(() => {})

    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: bare div is the propagation probe this test needs
      // biome-ignore lint/a11y/useKeyWithClickEvents: click-only probe — keyboard interaction is not under test
      <div onClick={() => (parentClicked = true)}>
        {controlChips([makeControl({ onClick: handleClick })])}
      </div>
    )
    fireEvent.click(screen.getByRole('button'))
    expect(handleClick).toHaveBeenCalledTimes(1)
    expect(parentClicked).toBe(false)
  })

  test('renders label text', () => {
    render(controlChips([makeControl({ label: 'Use' })]))
    expect(screen.getByText('Use')).toBeTruthy()
  })

  test('falls back to ariaLabel when no label is set', () => {
    render(controlChips([makeControl({ label: undefined })]))
    expect(screen.getByText('Test action')).toBeTruthy()
  })

  test('applies custom className from control', () => {
    render(controlChips([makeControl({ className: 'my-custom' })]))
    const button = screen.getByRole('button')
    expect(button.className).toContain('my-custom')
  })

  // Every control renders at the Mini Size, a chip's height in the head's chip
  // group: a strip that mixed heights would read as unrelated chips.
  test('renders at the stamp rung', () => {
    render(controlChips([makeControl()]))
    expect(screen.getByRole('button').className).toContain('su-btn--mini')
  })

  test('empty controls array renders nothing', () => {
    const { container } = render(controlChips([]))
    expect(container.innerHTML).toBe('')
  })

  test('hidden controls are not rendered', () => {
    const controls = [
      makeControl({ key: 'visible', ariaLabel: 'Visible', label: 'Visible' }),
      makeControl({ key: 'hidden', ariaLabel: 'Hidden', label: 'Hidden', hidden: true })
    ]
    render(controlChips(controls))
    expect(screen.getByLabelText('Visible')).toBeTruthy()
    expect(screen.queryByLabelText('Hidden')).toBeNull()
  })

  test('all-hidden controls renders nothing', () => {
    const { container } = render(controlChips([makeControl({ hidden: true })]))
    expect(container.innerHTML).toBe('')
  })

  test("a disabled control wears Button's one disabled treatment", () => {
    render(controlChips([makeControl({ disabled: true })]))
    const button = screen.getByRole('button')
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(button.className).toContain(DISABLED)
  })

  test('disabled control does not fire onClick', () => {
    const handleClick = mock(() => {})
    render(controlChips([makeControl({ onClick: handleClick, disabled: true })]))
    fireEvent.click(screen.getByRole('button'))
    expect(handleClick).toHaveBeenCalledTimes(0)
  })

  // Icon-only controls (design `.ctl`): an `icon` with no `label`
  // renders a square icon button (the live-sheet per-card remove/swap cluster).
  const RemoveGlyph = ({ className }: { className?: string }) => (
    <svg className={className} data-testid="remove-glyph" aria-hidden="true" />
  )

  test('icon + no label renders an icon-only square button', () => {
    render(
      controlChips([
        makeControl({ label: undefined, ariaLabel: 'Remove Charge', icon: RemoveGlyph })
      ])
    )
    const button = screen.getByLabelText('Remove Charge')
    // The accessible name comes from ariaLabel, not visible text.
    expect(button.textContent).toBe('')
    // Button's mini rung, the action chip a Compact's controls share (not the
    // 36px icon square), so an icon button and a worded one share a row.
    expect(button.className).toContain('su-btn--mini')
    expect(button.className).not.toContain('su-btn--icon-only')
    // No fixed 28/32px square. Checked per class TOKEN rather than as a
    // substring, because a substring match also fires on any variant-prefixed
    // or pseudo-element utility that merely CONTAINS a size (`before:h-8`,
    // `sm:w-8`) — which sizes something other than this box, and is not what
    // this assertion is about.
    const sized = button.className.split(/\s+/).filter(c => /^[hw]-\d/.test(c))
    expect(sized).toEqual([])
    // The provided icon renders inside.
    expect(screen.getByTestId('remove-glyph')).toBeTruthy()
  })

  test('a danger icon control is a RED stamp, not neutral chrome', () => {
    render(
      controlChips([
        makeControl({
          label: undefined,
          ariaLabel: 'Remove Charge',
          icon: RemoveGlyph,
          variant: 'danger'
        })
      ])
    )
    // Remove is the one control in the strip that DESTROYS something; in
    // paper-and-ink it read like the fold chevron beside it.
    const button = screen.getByLabelText('Remove Charge')
    // Rust, the action colour, never a state colour (§3.1).
    expect(button.classList.contains('su-btn--primary')).toBe(true)
    // Not the paper button, which would paint it paper-and-ink.
    expect(button.classList.contains('su-btn--default')).toBe(false)
  })

  test('icon-only control carries no width-keyed tap floor of its own', () => {
    render(
      controlChips([makeControl({ label: undefined, ariaLabel: 'Remove', icon: RemoveGlyph })])
    )
    const button = screen.getByLabelText('Remove')
    // A control is its strip's Size on every pointer (R12): a 44px floor here
    // would grow the strip's Mini plate from a chip's height.
    expect(button.className).not.toContain('min-h-11')
    expect(button.className).not.toContain('min-w-11')
  })

  test('icon-only control fires onClick', () => {
    const handleClick = mock(() => {})
    render(
      controlChips([
        makeControl({
          label: undefined,
          ariaLabel: 'Remove',
          icon: RemoveGlyph,
          onClick: handleClick
        })
      ])
    )
    fireEvent.click(screen.getByLabelText('Remove'))
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  test('icon WITH a label keeps the worded button', () => {
    render(controlChips([makeControl({ label: 'Buy', ariaLabel: 'Buy', icon: RemoveGlyph })]))
    // Label present → not the icon-only path; the text still renders.
    expect(screen.getByText('Buy')).toBeTruthy()
    const button = screen.getByRole('button')
    expect(button.className).not.toContain('h-8')
  })
})
