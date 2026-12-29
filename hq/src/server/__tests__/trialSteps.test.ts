/**
 * While an upgrade is on trial, hq does only what is listed here (core's trial/setting.ts). A step added to its start
 * before that point fails this until it is read: it must delete no file, start no work and reach nobody, since an
 * upgrade that is put back can't undo it. A step that does any of these goes after the trial's return.
 */
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const STEPS = [
  // Express's setting for a proxy in front, and rows made once on an empty database.
  'app.set',
  'prisma.agent.create',
  'prisma.siteConfig.create',
  'prisma.siteConfig.update',
  'applyDefaultPictures',
  'ensureBuiltInSkills',
  'ensureDefaultOrg',
  'ensureDefaultSite',
  'ensureHqRelay',
  'ensureKernelDefinition',
  'ensureKernelSkills',
  'ensureOrgPackage',
  'ensurePersonalProjectsForEveryone',
  'installImageTemplates',
  'placeUnplacedSites',
  'seedDemoOrganisation',
  'seedPlatformSkills',
  'seedsInsteadOfFirstAdmin',
  'startFirstAdminAndControlSocket',
  'startLogging',
  'trustedProxyCount',
  'validateEnv',
  'writePlatformPackage',
]

const CALL = /(?<![.\w])([a-zA-Z][\w.]*)\(/g
/** Lines of the log, and what only reads or ends. */
const HARMLESS = /^logger\.|\.slice$|^process\.exit$|\.(find\w+|count)$/
// `user(s)` and `site(s)` are words of its log lines.
const NOT_STEPS = new Set(['if', 'for', 'catch', 'String', 'setupServer', 'isUpgradeTrial', 'site', 'user'])

describe('what hq does on trial', () => {
  it('is only what is listed', () => {
    const text = fs.readFileSync(new URL('../setup.ts', import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')
    const from = text.indexOf('export const setupServer')
    const to = text.indexOf('isUpgradeTrial(process.env)', from)
    expect(from).toBeGreaterThan(-1)
    expect(to).toBeGreaterThan(from)
    const steps = new Set([...text.slice(from, to).matchAll(CALL)].map(m => m[1]).filter(n => !NOT_STEPS.has(n) && !HARMLESS.test(n)))
    expect([...steps].sort()).toEqual([...STEPS].sort())
  })
})
