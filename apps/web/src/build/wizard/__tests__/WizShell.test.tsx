/**
 * WizShell render tests: a wizard step is its title and its content (N6) —
 * the page of a split view, its h1 the one heading, no frame or head band round
 * it, the steps down the side half.
 */

import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { WizShell } from '../WizShell'

function renderStep() {
  return render(
    <WizShell
      kind="mech"
      eyebrow="New Mech"
      steps={['Gain Scrap', 'Chassis', 'Review']}
      active={1}
      title="Choose your Chassis"
      onCancel={() => {}}
      onNext={() => {}}
      submitLabel="Create Mech"
    >
      <p>Step content</p>
    </WizShell>
  )
}

describe('WizShell', () => {
  test('back from sign-in on the last step, the bar says the Create is still to press (r5 C14)', () => {
    render(
      <WizShell
        kind="pilot"
        eyebrow="New Pilot"
        steps={['Class', 'Review']}
        active={1}
        title="Review"
        onCancel={() => {}}
        onNext={() => {}}
        submitLabel="Create Pilot"
        signedInBack
      >
        <p>Step content</p>
      </WizShell>
    )
    expect(screen.getByText('Signed in. Press Create Pilot to save it.')).toBeTruthy()
  })

  test('a page the browser translated keeps working when the note beside Next changes and goes', () => {
    const step = (footerNote?: string) => (
      <WizShell
        kind="pilot"
        eyebrow="New Pilot"
        steps={['Class', 'Review']}
        active={0}
        title="Class"
        onCancel={() => {}}
        onNext={() => {}}
        nextDisabled={footerNote !== undefined}
        footerNote={footerNote}
        submitLabel="Create Pilot"
      >
        <p>Step content</p>
      </WizShell>
    )
    const view = render(step('Choose a Class'))
    // What Chrome's translator does: each text node moves into a <font>.
    const note = screen.getByRole('status')
    const walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT)
    const texts: Node[] = []
    while (walker.nextNode()) texts.push(walker.currentNode)
    for (const text of texts) {
      const font = document.createElement('font')
      text.parentNode?.replaceChild(font, text)
      font.append(text)
    }
    view.rerender(step('Choose your first Ability'))
    expect(note.textContent).toBe('Choose your first Ability')
    view.rerender(step())
    expect(note.childNodes).toHaveLength(0)
  })

  test('the Next button says "Next:" once, in the text a reader reads (RR2-19)', () => {
    renderStep()
    const next = screen.getByRole('button', { name: 'Next: Review' })
    expect(next.textContent?.match(/Next:/g)).toHaveLength(1)
    expect(next.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull()
  })

  test('every step opens at the top with focus on its heading; a builder opened afresh moves none (PT-20)', () => {
    const scrollTo = mock((..._args: unknown[]) => {})
    const original = window.scrollTo
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo
    const step = (active: number, title: string) => (
      <WizShell
        kind="mech"
        eyebrow="New Mech"
        steps={['Gain Scrap', 'Chassis', 'Review']}
        active={active}
        title={title}
        onCancel={() => {}}
        onNext={() => {}}
        submitLabel="Create Mech"
      >
        <p>Step content</p>
      </WizShell>
    )
    try {
      const view = render(step(0, 'Gain Scrap'))
      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(document.activeElement === document.body).toBe(true)
      view.rerender(step(1, 'Choose your Chassis'))
      expect(scrollTo).toHaveBeenCalledTimes(2)
      const h1 = screen.getByRole('heading', { level: 1 })
      expect(document.activeElement).toBe(h1)
      expect(h1.getAttribute('tabindex')).toBe('-1')
      // The same step drawn again moves nothing.
      view.rerender(step(1, 'Choose your Chassis'))
      expect(scrollTo).toHaveBeenCalledTimes(2)
    } finally {
      window.scrollTo = original
    }
  })

  test("the step's title is the page's h1, read with its place in the steps", () => {
    renderStep()
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe('Step 2 of 3 · Choose your Chassis')
    expect(h1.closest('article')).toBeTruthy()
  })

  test('the step is the page: its title the one h1, no frame or head band round it', () => {
    const { container } = renderStep()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByText('New Mech').tagName).toBe('P')
    expect(screen.getByText('Step content').closest('.su-box')).toBeNull()
    expect(container.querySelector('.su-entity-compact__head')).toBeNull()
  })

  test('the steps stand down the side half, each with what it holds (Jrvs, Dec 23)', () => {
    render(
      <WizShell
        kind="mech"
        eyebrow="New Mech"
        steps={['Chassis', 'Review']}
        active={1}
        title="Review"
        picks={['Mazona']}
        onCancel={() => {}}
        onNext={() => {}}
        submitLabel="Create Mech"
      >
        <p>Step content</p>
      </WizShell>
    )
    const steps = screen.getByRole('navigation', { name: 'Steps' })
    expect(steps.closest('.su-split-page__side')).not.toBeNull()
    expect(steps.textContent).toContain(', Mazona')
  })

  test("a phone's head says how far along it is, once: the heading says it to a reader", () => {
    const { container } = renderStep()
    const count = container.querySelector('.su-wiz-count')
    expect(count?.textContent).toBe('Step 2 of 3')
    expect(count?.getAttribute('aria-hidden')).toBe('true')
  })

  test("the dock's ⋯ holds Cancel and the off-rules way out, a phone's rows (R44)", async () => {
    const onEscape = mock(() => {})
    const media = window.matchMedia
    window.matchMedia = ((query: string) => ({
      ...media.call(window, query),
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as typeof window.matchMedia
    try {
      render(
        <WizShell
          kind="mech"
          eyebrow="New Mech"
          steps={['Chassis', 'Review']}
          active={0}
          title="Choose your Chassis"
          onCancel={() => {}}
          onNext={() => {}}
          onEscape={onEscape}
          submitLabel="Create Mech"
        >
          <p>Step content</p>
        </WizShell>
      )
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
      expect(await screen.findByRole('menuitem', { name: 'Cancel' })).toBeTruthy()
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'Off-rules build? Build it on the Live Sheet' })
      )
      expect(onEscape).toHaveBeenCalledTimes(1)
    } finally {
      window.matchMedia = media
    }
  })

  test('a wide screen has Cancel in the dock, so its ⋯ does not say it again', async () => {
    render(
      <WizShell
        kind="mech"
        eyebrow="New Mech"
        steps={['Chassis', 'Review']}
        active={0}
        title="Choose your Chassis"
        onCancel={() => {}}
        onNext={() => {}}
        onEscape={() => {}}
        submitLabel="Create Mech"
      >
        <p>Step content</p>
      </WizShell>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await screen.findByRole('menuitem', { name: /Off-rules/ })
    expect(screen.queryByRole('menuitem', { name: 'Cancel' })).toBeNull()
  })

  test('signed out: step 1 says saving needs a sign-in; Review keeps the build as a file (r2 D2, D3)', () => {
    const kept: string[] = []
    const shell = (active: number, signedOut: boolean) => (
      <WizShell
        kind="mech"
        eyebrow="New Mech"
        steps={['Chassis', 'Review']}
        active={active}
        title="Step"
        onCancel={() => {}}
        onNext={() => {}}
        submitLabel="Create Mech"
        tryNote={signedOut && active === 0 ? 'Saving needs a free sign-in.' : undefined}
        keepAsFile={
          signedOut && active === 1
            ? {
                fileName: 'salvageunion-mech-diva.json',
                onDownload: () => kept.push('file') > 0,
                onPrint: () => kept.push('paper')
              }
            : undefined
        }
      >
        <p>Step content</p>
      </WizShell>
    )
    const view = render(shell(0, true))
    expect(screen.getByText('Saving needs a free sign-in.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
    view.rerender(shell(1, true))
    expect(screen.queryByText('Saving needs a free sign-in.')).toBeNull()
    // Download says what it gives before it is pressed, and that it came (r3 E2).
    expect(screen.getByText(/Download saves salvageunion-mech-diva\.json/)).toBeTruthy()
    expect(screen.queryByText('Downloaded salvageunion-mech-diva.json.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    expect(screen.getByText('Downloaded salvageunion-mech-diva.json.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(kept).toEqual(['file', 'paper'])
    // It stands before the build, where it is seen with Create.
    const keep = screen.getByText('Keep it without an account')
    expect(
      keep.compareDocumentPosition(screen.getByText('Step content')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    view.rerender(shell(1, false))
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
  })
})

describe('a locked Next', () => {
  test('a locked Next says why beside it, and a press goes to what it waits for', () => {
    const onNext = mock(() => {})
    const view = render(
      <WizShell
        kind="pilot"
        eyebrow="New Pilot"
        steps={['Class', 'Review']}
        active={0}
        title="Class"
        onCancel={() => {}}
        onNext={onNext}
        nextDisabled
        submitLabel="Create Pilot"
        footerNote="Choose your first Ability"
        noteTargetId="the-abilities"
      >
        <div id="the-abilities">
          <input aria-label="Jury Rig" type="radio" />
        </div>
      </WizShell>
    )
    const next = screen.getByRole('button', { name: 'Next: Review' })
    expect(next.hasAttribute('disabled')).toBe(false)
    expect(next.getAttribute('aria-disabled')).toBe('true')
    const note = view.container.querySelector(`#${next.getAttribute('aria-describedby')}`)
    expect(note?.textContent).toBe('Choose your first Ability')
    expect(note?.hasAttribute('data-asked')).toBe(false)
    fireEvent.click(next)
    expect(onNext).not.toHaveBeenCalled()
    expect(note?.hasAttribute('data-asked')).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Jury Rig' }))
  })
})
