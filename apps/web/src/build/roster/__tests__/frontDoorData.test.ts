import { describe, expect, test } from 'bun:test'

/**
 * The front door renders the same with no reference data loaded as
 * with the whole dataset, and reads nothing it does not hold for (a reader
 * that falls back on a missing schema degrades silently, `readReference`).
 *
 * In a SUBPROCESS on purpose: every bunfig here preloads the whole dataset
 * (`tools/testPreload.ts`) and a loaded schema is never unloaded, so in-process
 * the subset could not be told from everything. A bare `bun -e` child has no
 * preload, the way the app's first paint has only what it asked for.
 */
function renderFrontDoor(data: 'none' | 'all'): { markup: string; stderr: string } {
  const script = `
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { SalvageUnionReference } = await import('salvageunion-reference')
    await SalvageUnionReference.preload(${data === 'all' ? "'all'" : '[]'})
    const { BuildFrontDoor } = await import('${import.meta.dir}/../FrontDoor.tsx')
    process.stdout.write(renderToStaticMarkup(createElement(BuildFrontDoor)))
  `
  const proc = Bun.spawnSync(['bun', '-e', script], {
    cwd: import.meta.dir,
    stdout: 'pipe',
    stderr: 'pipe'
  })
  expect(proc.exitCode).toBe(0)
  return { markup: proc.stdout.toString(), stderr: proc.stderr.toString() }
}

describe('Build’s front door', () => {
  test('reads none of the reference data where no draft is kept', () => {
    const none = renderFrontDoor('none')
    expect(none.stderr).toBe('')
    expect(none.markup).toContain('Start here')
    expect(none.markup).toBe(renderFrontDoor('all').markup)
  })
})
