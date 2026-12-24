/**
 * Integration tests for CrawlerWizard on the WizShell skeleton, in the
 * Union Crawler's book order (pp.212–213):
 *
 *   Choose a Crawler Type (radio entity cards) → Note your Crawler
 *   Statistics (display-only) → Arm the Armament Bay (Tech-1
 *   weapons, min 1, mutations-derived cap) → Name your Crew (roster rows →
 *   IdentityFields) → Name your Crawler (name + scrap pool) → Review →
 *   submit.
 *
 * Uses the real wizard, real SalvageUnionReference data, real Zod validation,
 * and the real in-memory entityStore, signed in with server commits stubbed
 * (the reference dataset is preloaded via bunfig.toml).
 */

import { describe, expect, it, mock } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getEntitySlug, nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import { isWeaponSystem } from 'salvageunion-reference/rules'
import { mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { must } from '../../../components/__tests__/must'
import { gameScope } from '../../../replica/replica'
import { foldRoomMessage } from '../../../replica/roomSocket'
import { useUnits } from '../../../replica/units'
import {
  addOne,
  clickButton,
  clickNext,
  fillIdentity,
  getNextButton,
  getStep,
  isPicked,
  pickRadio,
  removeOne,
  withWizardStore
} from '../../__tests__/wizardHarness'
import { CrawlerWizard } from '../CrawlerWizard'

withWizardStore('crawler')

// ---------------------------------------------------------------------------
// Helpers (WizShell skeleton)
// ---------------------------------------------------------------------------

function renderWizard() {
  return render(<CrawlerWizard onComplete={() => {}} onCancel={() => {}} />)
}

/** Choose `type` (a row's radio), then on to the Armament Bay. */
async function walkToArmament(type: string): Promise<void> {
  await waitFor(() => screen.getByRole('radio', { name: type }))
  await pickRadio(type)
  await clickNext() // -> Armament Bay
}

/** Open a crew row's fields: the row's radio, named for its Bay or type. */
async function expandRow(name: string): Promise<void> {
  await pickRadio(name)
}

/**
 * First WEAPONS (damage-dealing) system at a tech level. The Armament-Bay cap
 * counts only weapons systems, so count assertions must install a weapon.
 */
function weaponSystemAtTL(tl: number): { id: string; name: string } {
  const found = SalvageUnionReference.Systems.findAll(
    s => typeof s.techLevel === 'number' && s.techLevel === tl && isWeaponSystem(s)
  )[0]
  if (!found) throw new Error(`No weapons system at TL ${tl} in reference data`)
  return found as { id: string; name: string }
}

/** All WEAPONS systems at or below a tech level. */
function weaponSystemsUpToTL(tl: number): Array<{ id: string; name: string }> {
  return SalvageUnionReference.Systems.findAll(
    s => typeof s.techLevel === 'number' && s.techLevel <= tl && isWeaponSystem(s)
  ) as Array<{ id: string; name: string }>
}

/** First NON-weapon system at a tech level — must NOT appear in the catalog. */
function nonWeaponSystemAtTL(tl: number): { id: string; name: string } {
  const found = SalvageUnionReference.Systems.findAll(
    s => typeof s.techLevel === 'number' && s.techLevel === tl && !isWeaponSystem(s)
  )[0]
  if (!found) throw new Error(`No non-weapon system at TL ${tl} in reference data`)
  return found as { id: string; name: string }
}

// ---------------------------------------------------------------------------
// Create mode
// ---------------------------------------------------------------------------

describe('CrawlerWizard — create mode', () => {
  it('in a Campaign, step 1 counts the Campaign’s pilots and mechs, not your own (r3 L4)', async () => {
    const view = render(<CrawlerWizard gameId="g1" onComplete={() => {}} onCancel={() => {}} />)
    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    // Before the Game's room answers, no count at all: never your Builder's.
    expect(view.container.textContent).not.toContain('so far')
    const unit = (kind: 'pilot' | 'mech', body: { id: string }) => ({
      kind,
      appId: body.id,
      gameId: 'g1',
      owner: 'someone-else',
      publicRead: false,
      body,
      headSeq: 1,
      fieldSeqs: {},
      updatedAt: 1
    })
    await act(async () => {
      foldRoomMessage(gameScope('g1'), {
        type: 'snapshot',
        units: [
          unit('pilot', pilotFixture({ id: 'p1', gameId: 'g1' })),
          unit('pilot', pilotFixture({ id: 'p2', gameId: 'g1' })),
          unit('mech', mechFixture({ id: 'm1', gameId: 'g1' }))
        ],
        records: { game: [{ appId: 'game', body: { primaryCrawlerId: null }, updatedAt: 0 }] },
        links: []
      })
    })
    expect(view.container.textContent).toContain('(This Campaign has 2 Pilots and 1 Mech so far.)')
    expect(view.container.textContent).not.toContain('You have')
  })

  it('step 1 renders the five types as radio entity cards with a mutations badge + detail', async () => {
    renderWizard()

    expect(screen.getAllByText('Choose a Crawler Type').length).toBeGreaterThan(0)
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Battle' })).toBeTruthy()
    })
    for (const name of ['Augmented', 'Engineering', 'Exploratory', 'Trade Caravan']) {
      expect(screen.getByRole('radio', { name })).toBeTruthy()
    }

    // No selection yet — Next is gated with a reason.
    expect(getNextButton().disabled).toBe(true)
    // Said on the step, and on the action bar where the Next is (U8).
    expect(screen.getByRole('status').textContent).toMatch(/Choose your Crawler type/i)
    expect(screen.getByRole('button', { name: /^First: Choose your Crawler type/ })).toBeTruthy()

    // Selecting Battle shows its full detail card: the unique Ability + NPC.
    await pickRadio('Battle')
    await waitFor(() => {
      expect(screen.getAllByText('Improved Armour and Armaments').length).toBeGreaterThan(0)
      expect(screen.getAllByText('Grizzled Veteran').length).toBeGreaterThan(0)
    })
    expect(getNextButton().disabled).toBe(false)
  })

  it('step 1’s type table takes the pane and wraps its Ability, kept on a phone over Weapons (r5 C16)', async () => {
    const { container } = renderWizard()
    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    expect(container.querySelector('.su-wiz-compare-layout--under')).not.toBeNull()
    const head = (label: string) =>
      [...container.querySelectorAll('thead th')].find(th => th.textContent === label)
    expect(head('Ability')?.getAttribute('data-kind')).toBe('line')
    expect(head('Ability')?.hasAttribute('data-phone')).toBe(true)
    expect(head('Weapons')?.hasAttribute('data-phone')).toBe(false)
  })

  it('the Augmented type surfaces the +1 Training Point callout (text only)', async () => {
    renderWizard()
    await waitFor(() => screen.getByRole('radio', { name: 'Augmented' }))
    await pickRadio('Augmented')
    await waitFor(() => {
      expect(screen.getByText(/\+1 Training Point/)).toBeTruthy()
      expect(screen.getByText(/Augment ability tree only/)).toBeTruthy()
    })
  })

  it('step 1 shows the fixed TL1 statistics under the pick, with the derived SP breakdown (Battle 20 + 5 = 25)', async () => {
    renderWizard()
    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    await pickRadio('Battle')

    const breakdown = screen.getByTestId('sp-breakdown')
    expect(breakdown.textContent).toContain('20 + 5 type bonus')
    expect(breakdown.textContent).toContain('25')
    // Display-only: no Tech Level input exists, Next is never gated here.
    expect(screen.queryByLabelText(/Tech Level/i)).toBeNull()
    expect(getNextButton().disabled).toBe(false)
  })

  it('TL-filters the Armament step to Tech 1 weapons only (non-weapons excluded)', async () => {
    renderWizard()
    await walkToArmament('Battle')

    const tl1 = weaponSystemAtTL(1)
    const tl2 = weaponSystemAtTL(2)
    const nonWeapon = nonWeaponSystemAtTL(1)
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: tl1.name })).toBeTruthy()
    })
    // Higher-TL weapons are FILTERED OUT (never rendered), as are non-weapons.
    expect(screen.queryByRole('radio', { name: tl2.name })).toBeNull()
    expect(screen.queryByRole('radio', { name: nonWeapon.name })).toBeNull()
  })

  it('gates the Armament step on the minimum-1 weapon mount', async () => {
    renderWizard()
    await walkToArmament('Engineering')

    // Nothing mounted — Next is locked with the reason in the footer.
    expect(getNextButton().disabled).toBe(true)
    expect(screen.getByRole('status').textContent).toMatch(/Mount at least one Weapons System/i)

    const weapon = weaponSystemAtTL(1)
    await addOne(weapon.name)
    expect(getNextButton().disabled).toBe(false)
  })

  it('hard-caps installs at the mutations-derived type allowance (Engineering = 1)', async () => {
    renderWizard()
    await walkToArmament('Engineering')

    const weapons = weaponSystemsUpToTL(1)
    expect(weapons.length).toBeGreaterThanOrEqual(2)
    const [first, second] = weapons

    await waitFor(() => {
      expect(getStep(must(first).name, 'Increase').getAttribute('aria-disabled')).toBeNull()
    })
    expect(getStep(must(second).name, 'Increase').getAttribute('aria-disabled')).toBeNull()

    // Mount one — the count hits the cap and every other row's + is off.
    await addOne(must(first).name)
    expect(screen.getByTestId('weapon-system-count').textContent).toContain('1/1')
    expect(getStep(must(second).name, 'Increase').getAttribute('aria-disabled')).toBe('true')
    // The mounted row's − stays live so it can be swapped out.
    expect(getStep(must(first).name, 'Decrease').getAttribute('aria-disabled')).toBeNull()

    // Removing it frees the slot — the other weapon can be mounted again.
    await removeOne(must(first).name)
    expect(screen.getByTestId('weapon-system-count').textContent).toContain('0/1')
    await waitFor(() => {
      expect(getStep(must(second).name, 'Increase').getAttribute('aria-disabled')).toBeNull()
    })
  })

  it('a Battle Crawler mounts two — and a type change re-clamps with a toast', async () => {
    renderWizard()
    await walkToArmament('Battle')

    const weapons = weaponSystemsUpToTL(1)
    const [first, second] = weapons
    await waitFor(() => screen.getByRole('radio', { name: must(first).name }))
    await addOne(must(first).name)
    await addOne(must(second).name)
    expect(screen.getByTestId('weapon-system-count').textContent).toContain('2/2')

    // Back to step 1: switching Battle → Engineering re-clamps to 1 slot,
    // dropping the NEWEST mount.
    await clickButton(/Crawler Type/i)
    await pickRadio('Engineering')
    await clickNext() // -> Armament Bay
    expect(screen.getByTestId('weapon-system-count').textContent).toContain('1/1')
  })

  it('walks every step and creates a TL1 Battle crawler seeded at the DERIVED full SP', async () => {
    const onComplete = mock(() => {})
    render(<CrawlerWizard onComplete={onComplete} onCancel={() => {}} />)

    const battle = must(SalvageUnionReference.Crawlers.getByName('Battle'))
    const commandBay = must(SalvageUnionReference.CrawlerBays.getByName('Command Bay'))

    // --- Step 1: Choose a Crawler Type ---
    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    await pickRadio('Battle')
    // The book's Statistics step (display-only) stands under the pick.
    expect(screen.getByTestId('sp-breakdown')).toBeTruthy()
    await clickNext()

    // --- Step 2: Arm the Armament Bay (min 1, Tech 1 weapons) ---
    const tl1 = weaponSystemAtTL(1)
    await addOne(tl1.name)
    expect(screen.getByTestId('weapon-system-count').textContent).toContain('1/')
    await clickNext()

    // --- Step 3: Name your Crawler and its crew leads (crew rows → fields) ---
    await expandRow('Battle')
    await fillIdentity('grizzled veteran name', 'Vex')
    await fillIdentity('grizzled veteran motto', 'No retreat')
    await expandRow('Command Bay')
    await fillIdentity('princeps name', 'Maddox')
    await fillIdentity('princeps keepsake', 'A medal')

    // The Crawler's name (+ scrap pool; NO upgrade pool input), in the same step.
    expect(screen.queryByLabelText(/Upgrade Pool/i)).toBeNull()
    await fillIdentity('crawler name', 'Bay Wagon')
    fireEvent.change(screen.getByLabelText(/Scrap T2/i), { target: { value: '3' } })
    await clickNext()

    // --- Review → submit ('Create Crawler') ---
    await clickButton(/Create Crawler/i)

    await waitFor(() => {
      const crawlers = useUnits.getState().list('crawler')
      expect(crawlers.length).toBe(1)
      const c = must(crawlers[0])
      expect(c.name).toBe('Bay Wagon')
      expect(c.techLevel).toBe(1)
      expect(c.type).toBe(getEntitySlug(battle))
      expect(c.schemaVersion).toBe(1)
      expect(c.systems).toEqual([nameToSlug(tl1.name)])
      expect(c.scrapPool).toEqual({ tl2: 3 })
      // upgradePool is FIXED at 0 at creation (input removed).
      expect(c.upgradePool).toBe(0)
      // The record stores NO SP maximum and NO type bonus — max SP derives at
      // read. currentSP seeds at the DERIVED full (20 base + 5 Battle) = 25.
      expect(c.maxSpOverride).toBeUndefined()
      expect(c.currentSP).toBe(25)

      // Base bay set seeded (expansion bays excluded), NPCs at max HP (4)
      // where the bay has one.
      const baseBays = SalvageUnionReference.CrawlerBays.all().filter(b => !b.expansion)
      expect(c.crawlerBays?.length).toBe(baseBays.length)
      const expansionBays = SalvageUnionReference.CrawlerBays.all().filter(b => b.expansion)
      expect(expansionBays.length).toBeGreaterThan(0)
      for (const exp of expansionBays) {
        expect(c.crawlerBays?.some(e => e.bayRef === getEntitySlug(exp))).toBe(false)
      }
      const seeded = c.crawlerBays?.find(e => e.bayRef === getEntitySlug(commandBay))
      expect(seeded?.npcCurrentHP).toBe(4)
      expect(seeded?.npcName).toBe('Maddox')

      // Crew Keepsake routed to bayChoices; type NPC persisted to typeNpc.
      const keepsakeId = must(
        must(must(commandBay.npc).choices).find(ch => ch.name === 'Keepsake')
      ).id
      expect(c.bayChoices?.[getEntitySlug(commandBay)]?.[keepsakeId]).toEqual(['A medal'])
      expect(c.typeNpc?.npcName).toBe('Vex')
      expect(c.typeNpc?.npcCurrentHP).toBe(10) // the Grizzled Veteran's fixed HP
      const mottoId = must(must(must(battle.npc).choices).find(ch => ch.name === 'Motto')).id
      expect(c.bayChoices?.[getEntitySlug(battle)]?.[mottoId]).toEqual(['No retreat'])
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('name gate: cannot reach Create with an empty name', async () => {
    renderWizard()
    await walkToArmament('Battle')
    await addOne(weaponSystemAtTL(1).name) // satisfy the min-1 mount
    await clickNext() // Name & Crew Leads

    // Name left empty — Next stays disabled, Review/Create is unreachable.
    expect(getNextButton().disabled).toBe(true)
    expect(screen.getByText(/Name your Crawler to continue/i)).toBeTruthy()
    expect(useUnits.getState().list('crawler').length).toBe(0)
  })

  it('cancel calls onCancel', async () => {
    const onCancel = mock(() => {})
    render(<CrawlerWizard onComplete={() => {}} onCancel={onCancel} />)

    await clickButton(/Cancel/i)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('offers no bay catalog anywhere — bays are seeded, not chosen', async () => {
    renderWizard()

    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    await pickRadio('Battle')

    expect(screen.queryByLabelText('Bay entity slug')).toBeNull()
    expect(screen.queryByRole('button', { name: /Add Bay/i })).toBeNull()
  })
})

describe('CrawlerWizard — preselected type', () => {
  it('starts on the deep-linked crawler type', async () => {
    const battle = must(SalvageUnionReference.Crawlers.getByName('Battle'))
    render(
      <CrawlerWizard
        onComplete={() => {}}
        onCancel={() => {}}
        preselectType={getEntitySlug(battle)}
      />
    )
    await waitFor(() => screen.getByRole('radio', { name: 'Battle' }))
    expect(isPicked('Battle')).toBe(true)
    expect(getNextButton().disabled).toBe(false)
  }, 30000)
})
