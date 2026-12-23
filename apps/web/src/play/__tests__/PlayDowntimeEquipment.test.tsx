/** The Downtime step "Obtain Pilot Equipment" (Core Book p.225, p.228). */

import { beforeAll, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { downtimeStepNames, EQUIPMENT_STEP_NAME } from 'game-domain/rules/downtime'
import type { Crawler } from 'game-domain/schemas/crawler'
import { PilotEquipmentChooser } from '../../build/sheet/PilotAbilityTrainer'
import { crawlerFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { hydrateStores } from '../../components/__tests__/hydrateStores'
import { makeSingleUnitStore } from '../../components/__tests__/mockEntityStore'
import { PlayDowntimeEquipment } from '../PlayDowntimeEquipment'

beforeAll(hydrateStores)

const pilot = pilotFixture({ id: 'eq-pilot', name: 'Bonesaw' })
const crawler = (over: Partial<Crawler> = {}) =>
  crawlerFixture({
    id: 'eq-crawler',
    name: 'Rust Bucket',
    techLevel: 2,
    crawlerBays: [{ bayRef: 'armoury' }],
    ...over
  })
const show = (over?: Partial<Crawler>, onChoose = () => {}) =>
  render(<PlayDowntimeEquipment crawler={crawler(over)} onChoose={onChoose} canWrite />)

test('the step is the guide’s own', () => {
  expect(downtimeStepNames()).toContain(EQUIPMENT_STEP_NAME)
})

test('Choose equipment opens on the Crawler’s Tech Level and lower', () => {
  const onChoose = mock(() => {})
  show({}, onChoose)
  expect(screen.getByText(/one piece of Tech 2 or lower/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Choose equipment' }))
  expect(onChoose).toHaveBeenCalledTimes(1)
  render(<PilotEquipmentChooser pilot={pilot} techLevel={2} onClose={() => {}} />)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('button', { name: /show all tech levels/i })).toBeTruthy()
})

test('a Battle Crawler gives two; a Damaged Armoury, or none, says so', () => {
  const battle = show({ type: 'battle' })
  expect(screen.getByText(/two pieces of Tech 2 or lower/)).toBeTruthy()
  battle.unmount()
  const damaged = show({ crawlerBays: [{ bayRef: 'armoury', condition: 'damaged' }] })
  expect(screen.getByText(/Armoury is Damaged/)).toBeTruthy()
  damaged.unmount()
  show({ crawlerBays: [] })
  expect(screen.getByText(/has no Armoury/)).toBeTruthy()
})

test('an item already carried has no press in the list that would take it off', () => {
  const armed = { ...pilot, equipment: ['first-aid-kit'] }
  render(
    <PilotEquipmentChooser
      pilot={armed}
      techLevel={1}
      onClose={() => {}}
      store={makeSingleUnitStore('pilot', armed)}
    />
  )
  const list = screen.getByRole('dialog').querySelector('.su-searcher__list') as HTMLElement
  expect(within(list).queryByRole('button', { name: /(Add|Remove).*First Aid Kit/ })).toBeNull()
  expect(within(list).getByRole('button', { name: /Add.*Epoxy Gun/ })).toBeTruthy()
})
