import type { Page } from '@playwright/test'
import { signIn } from './auth'
import { PEOPLE, SAMPLE_PASSWORD } from './spacesSample.mjs'

// The sample organisation's people, signed in by name: what spaces.spec.ts and spacesChanges.spec.ts share.

export type Who = keyof typeof PEOPLE
export const as = (page: Page, who: Who) => signIn(page, { username: PEOPLE[who].username, password: SAMPLE_PASSWORD })
