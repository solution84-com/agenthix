/** A content method newer than the version a site speaks is never opened on it (channel/methodSince.ts). */
import { describe, expect, it, vi } from 'vitest'
import { ARTEFACT_SITE_METHODS, LOCATION_FILE_METHODS } from '@agenthix/core'

const { opened } = vi.hoisted(() => ({ opened: [] as string[] }))
vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../registrationService', () => ({ authenticateSite: async () => null, siteExists: async () => false }))
vi.mock('../../../fleet/replacedSite', () => ({ replacedSiteAt: async () => null }))
vi.mock('../../channel/siteStatusStore', () => ({ prismaSiteStatusStore: {} }))
vi.mock('../contentChannelRegistry', () => ({
  ContentChannelRegistry: class { open(_siteId: string, method: string) { opened.push(method); return Promise.resolve({}) } },
}))

import { openContentStream } from '../index'

const speaks = (major: number, minor: number) => async () => ({ major, minor })

describe('opening a content stream', () => {
  it('refuses a method newer than the site speaks, before anything is opened', async () => {
    await expect(openContentStream('s1', ARTEFACT_SITE_METHODS.place, {}, speaks(1, 1))).rejects.toMatchObject({
      name: 'ContentStreamFailed', code: 'unknown_method', message: expect.stringMatching(/speaks site protocol 1\.1, and this needs 1\.2 or later/),
    })
    await expect(openContentStream('s1', LOCATION_FILE_METHODS.uploadFile, {}, speaks(1, 0))).rejects.toMatchObject({ code: 'unknown_method' })
    expect(opened).toEqual([])
  })

  it('refuses it on a site whose version is not known', async () => {
    await expect(openContentStream('s1', ARTEFACT_SITE_METHODS.collect, {}, async () => null)).rejects.toMatchObject({ code: 'offline' })
    expect(opened).toEqual([])
  })

  it('opens it on a site that speaks its version, and never asks for a method as old as the protocol', async () => {
    await openContentStream('s1', ARTEFACT_SITE_METHODS.place, {}, speaks(1, 2))
    const never = vi.fn(async () => null)
    await openContentStream('s1', 'location.readFile', {}, never)
    expect(opened).toEqual([ARTEFACT_SITE_METHODS.place, 'location.readFile'])
    expect(never).not.toHaveBeenCalled()
  })
})
