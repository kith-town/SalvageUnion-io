import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { queryOpenMenu } from '../../__tests__/openMenu'
import { SearchField } from '../../atoms/SearchField'
import { HeaderMenu } from '../HeaderMenu'
import { ModalShell } from '../ModalShell'

describe('ModalShell', () => {
  test('renders title text when open', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="My Modal">
        <p>Content</p>
      </ModalShell>
    )
    // Title appears in header (visible) and as sr-only Dialog.Title + Dialog.Description
    const allInstances = screen.getAllByText('My Modal')
    expect(allInstances.length).toBeGreaterThan(0)
  })

  test('renders children when open', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="My Modal">
        <p>Modal content here</p>
      </ModalShell>
    )
    expect(screen.getByText('Modal content here')).toBeTruthy()
  })

  test('renders subtitle when provided', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="My Modal" subtitle="Sub info">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.getByText('Sub info')).toBeTruthy()
  })

  test('does not render subtitle when not provided', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="My Modal">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.queryByText('Sub info')).toBeNull()
  })

  test('calls onOpenChange when close button is clicked', () => {
    const onOpenChange = mock(() => {})
    render(
      <ModalShell open={true} onOpenChange={onOpenChange} title="Close Test">
        <p>Content</p>
      </ModalShell>
    )
    const closeButton = screen.getByRole('button', { name: /close/i })
    fireEvent.click(closeButton)
    expect(onOpenChange).toHaveBeenCalled()
  })

  test('renders nothing visible when closed', () => {
    render(
      <ModalShell open={false} onOpenChange={() => {}} title="Hidden Modal">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.queryByText('Hidden Modal')).toBeNull()
    expect(screen.queryByText('Content')).toBeNull()
  })

  test('the title is said once: the visible heading names the dialog (r6 F8)', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Accessible Title">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.getAllByText('Accessible Title')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Accessible Title' })).toBeTruthy()
    expect(screen.getByRole('dialog', { name: 'Accessible Title' })).toBeTruthy()
    expect(screen.getByRole('dialog').getAttribute('aria-describedby')).toBeNull()
  })

  test('a bare dialog, which draws its own frame, is named by a hidden title', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Bare Title" bare>
        <p>Content</p>
      </ModalShell>
    )
    const srOnly = Array.from(document.body.querySelectorAll<HTMLElement>('.su-sr-only'))
    expect(srOnly.filter(el => el.textContent === 'Bare Title')).toHaveLength(1)
  })

  test('role="alertdialog" renders an alert dialog instead of a dialog', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Delete Mira Cole?" role="alertdialog">
        <p>This cannot be undone.</p>
      </ModalShell>
    )
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('description={null} leaves the description to the children', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Delete Mira Cole?" description={null}>
        <p>This cannot be undone.</p>
      </ModalShell>
    )
    // Only the visible heading carries the title; no hidden Description restates it.
    expect(screen.getAllByText('Delete Mira Cole?')).toHaveLength(1)
  })

  // Chrome K7: three widths, and no other.
  for (const [width, cap] of [
    ['narrow', '28rem'],
    ['default', '48rem'],
    ['page', '72rem']
  ] as const) {
    test(`width="${width}" caps the popup at ${cap}`, () => {
      render(
        <ModalShell open={true} onOpenChange={() => {}} title="Width" width={width}>
          <p>Content</p>
        </ModalShell>
      )
      expect(screen.getByRole('dialog').style.maxWidth).toBe(cap)
    })
  }

  test('with no width, the popup is the default 48rem, an alertdialog too', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Confirm?" role="alertdialog">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.getByRole('alertdialog').style.maxWidth).toBe('48rem')
  })

  test('the popup takes no width class: its width is a style', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Width">
        <p>Content</p>
      </ModalShell>
    )
    expect(screen.getByRole('dialog').className).toBe('su-modal')
  })

  test('a dark band declares an ink ground for its ×, a light one a paper ground (K1)', () => {
    const { unmount } = render(
      <ModalShell open={true} onOpenChange={() => {}} title="Delete" tone="danger">
        <p>Content</p>
      </ModalShell>
    )
    const danger = screen.getByRole('button', { name: 'Close' })
    expect(danger.closest('[data-ground]')?.getAttribute('data-ground')).toBe('ink')
    unmount()
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Edit" tone="pilot">
        <p>Content</p>
      </ModalShell>
    )
    const edit = screen.getByRole('button', { name: 'Close' })
    expect(edit.closest('[data-ground]')?.getAttribute('data-ground')).toBe('paper')
  })

  test('the band wears what the dialog is about, ink for the rest; the body has its one margin', () => {
    const band = (tone?: 'campaign' | 'mech') => {
      const { unmount } = render(
        <ModalShell open={true} onOpenChange={() => {}} title="Edit" {...(tone ? { tone } : {})}>
          <p>Content</p>
        </ModalShell>
      )
      expect(screen.getByText('Content').parentElement?.className).toBe('su-modal-body')
      const drawn = screen.getByRole('dialog').innerHTML
      unmount()
      return drawn
    }
    expect(band()).toContain('var(--color-stamp)')
    expect(band('campaign')).toContain('var(--color-crawler-band)')
    expect(band('mech')).toContain('var(--color-mech)')
  })

  test('a backdrop press that closes a menu opened inside it leaves the dialog open', async () => {
    const changes: boolean[] = []
    const { rerender } = render(
      <ModalShell open onOpenChange={open => changes.push(open)} title="With a menu">
        <HeaderMenu
          trigger="Actions"
          sections={[[{ id: 'one', label: 'One', onSelect: () => {} }]]}
        />
      </ModalShell>
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Actions' }))
    })
    const host = document.querySelector('st-dialog') as HTMLElement
    const backdrop = () => {
      fireEvent.pointerDown(document.body)
      host.dispatchEvent(new CustomEvent('st-close', { detail: { reason: 'backdrop' } }))
    }
    backdrop()
    expect(changes).toEqual([])
    // An Escape still closes it.
    host.dispatchEvent(new CustomEvent('st-close', { detail: { reason: 'escape' } }))
    expect(changes).toEqual([false])
    // With no menu open, the backdrop closes it.
    rerender(
      <ModalShell open onOpenChange={open => changes.push(open)} title="With a menu">
        <p>No menu</p>
      </ModalShell>
    )
    backdrop()
    expect(changes).toEqual([false, false])
  })

  test('a dialog the browser shut while its owner keeps it open comes back', async () => {
    const changes: boolean[] = []
    render(
      <ModalShell open onOpenChange={open => changes.push(open)} title="Kept">
        <p>Body</p>
      </ModalShell>
    )
    await act(async () => {})
    const dialog = document.querySelector('st-dialog > dialog') as HTMLDialogElement
    expect(dialog.open).toBe(true)
    // A close request the browser does not let anyone cancel.
    await act(async () => {
      dialog.close()
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(changes).toEqual([false])
    expect(dialog.open).toBe(true)
  })

  test('opened from a menu’s row, it gives the focus back to the menu’s button', async () => {
    function Row() {
      const [asking, setAsking] = useState(false)
      return (
        <>
          <HeaderMenu
            trigger="More actions"
            sections={[[{ id: 'delete', label: 'Delete', onSelect: () => setAsking(true) }]]}
          />
          <ModalShell open={asking} onOpenChange={setAsking} title="Delete it?">
            <button type="button" onClick={() => setAsking(false)}>
              Keep it
            </button>
          </ModalShell>
        </>
      )
    }
    render(<Row />)
    const button = screen.getByRole('button', { name: 'More actions' })
    await act(async () => {
      fireEvent.click(button)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    })
    await waitFor(() => expect(queryOpenMenu() === null).toBe(true))
    const keep = screen.getByRole('button', { name: 'Keep it' })
    keep.focus()
    await act(async () => {
      fireEvent.click(keep)
    })
    await waitFor(() => expect(document.activeElement).toBe(button))
  })
})

describe('a dialog with something typed in it (`guard`)', () => {
  const guarded = () =>
    (screen.getByRole('dialog').closest('st-dialog') as (HTMLElement & { guard?: boolean }) | null)
      ?.guard ?? screen.getByRole('dialog').closest('st-dialog')?.hasAttribute('guard')

  test('is kept from a stray press or Escape; a search or a choice is nothing to lose', () => {
    render(
      <ModalShell open={true} onOpenChange={() => {}} title="Rename">
        <SearchField aria-label="Find" />
        <input aria-label="Name" />
      </ModalShell>
    )
    fireEvent.input(screen.getByLabelText('Find'), { target: { value: 'mule' } })
    expect(guarded()).toBeFalsy()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Nettle' } })
    expect(guarded()).toBeTruthy()
  })
})
