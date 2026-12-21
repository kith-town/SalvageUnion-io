import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SITE_URL } from '../../../lib/constants'
import { securityTxt } from '../securityTxt'

const NOW = new Date('2026-12-07T10:20:30.456Z')

const fields = (body: string) =>
  new Map(
    body
      .trimEnd()
      .split('\n')
      .map(line => {
        const at = line.indexOf(': ')
        return [line.slice(0, at), line.slice(at + 2)] as const
      })
  )

describe('security.txt', () => {
  test('carries the fields RFC 9116 requires, and where the file lives', () => {
    const file = fields(securityTxt(NOW))
    expect(file.get('Contact')).toMatch(/^https:\/\//)
    expect(file.get('Canonical')).toBe(`${SITE_URL}/.well-known/security.txt`)
    expect(file.get('Preferred-Languages')).toBe('en')
  })

  test('expires in the future, within the year the RFC recommends, in whole seconds', () => {
    const expires = fields(securityTxt(NOW)).get('Expires') ?? ''
    expect(expires).toBe('2027-06-05T10:20:30Z')
    const days = (new Date(expires).getTime() - NOW.getTime()) / 86_400_000
    expect(days).toBeGreaterThan(30)
    expect(days).toBeLessThan(365)
  })

  test('names the contact SECURITY.md names, and that file as its policy', () => {
    const policy = readFileSync(
      fileURLToPath(new URL('../../../../../../SECURITY.md', import.meta.url)),
      'utf8'
    )
    const file = fields(securityTxt(NOW))
    expect(policy).toContain(file.get('Contact') ?? 'no contact')
    expect(file.get('Policy')).toEndWith('/blob/main/SECURITY.md')
  })
})
