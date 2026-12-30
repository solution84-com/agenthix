/**
 * While an upgrade is on trial, the site does only what is listed here (core's trial/setting.ts). A step added to its
 * start before that point fails this until it is read: it must delete nothing, start no work and reach nobody, since an
 * upgrade that is put back can't undo it. A step that does any of these goes after the trial's return.
 */
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const CALL = /(?<![.\w])(?:await |void )?([a-zA-Z][\w.]*)\(/g
const NOT_STEPS = new Set(['if', 'isUpgradeTrial', 'catch', 'logger.error', 'problems.join', 'process.exit'])

function stepsBeforeTrial(file: string, from: string): string[] {
  const text = fs.readFileSync(new URL(file, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')
  const start = text.indexOf(from)
  const end = text.indexOf('isUpgradeTrial(process.env)', start)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return [...new Set([...text.slice(start + from.length, end).matchAll(CALL)].map(m => m[1]))].filter(n => !NOT_STEPS.has(n))
}

describe('what a site does before it listens', () => {
  it('does not reach hq, which may send work at once, whose agents then call the site', () => {
    const read = (file: string) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
    const boot = read('../setup.ts')
    const normal = boot.slice(boot.indexOf('await startHomeLinks('), boot.indexOf('return connectToHq'))
    expect(normal).toContain('await startContainerUpkeep()')
    expect(normal.replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/connectFromPairingSecretIfConfigured|hqConnectionManager\.(re)?start\(/)
    const main = read('../main.ts')
    expect(main.indexOf('await takeWork()')).toBeGreaterThan(main.indexOf('server.listen('))
  })
})

describe('what a site does on trial @SC-2676', () => {
  it('is only what is listed: the site\'s own process', () => {
    expect(stepsBeforeTrial('../setup.ts', 'export async function setupServer(): Promise<() => Promise<void>> {')).toEqual(['validateEnv', 'ensureSiteConfig', 'setContainerSiteId'])
  })

  it('is only what is listed: another machine\'s', () => {
    expect(stepsBeforeTrial('../homes/homeBoot.ts', 'export async function bootHome(): Promise<Home> {')).toEqual(['validateEnv', 'Error'])
  })
})
