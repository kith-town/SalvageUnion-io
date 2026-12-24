import { expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { must } from '../../../components/__tests__/must'
import { UnlearnedAbility } from '../UnlearnedAbility'

test('an ability not taken says so in words, with its cost, and has no control', () => {
  const ability = must(SalvageUnionReference.Abilities.getByName('Talk Shop'))
  const { container } = render(<UnlearnedAbility ability={ability} />)
  const row = must(container.querySelector('.su-unlearned'))
  expect(row.querySelector('.su-unlearned__note')?.textContent).toBe('Not learned · 3 AP')
  // Heard with the name; the note beside it is for the eye.
  expect(row.querySelector('.su-unlearned__name')?.textContent).toContain('Not learned')
  expect(row.querySelector('button')).toBeNull()
})
