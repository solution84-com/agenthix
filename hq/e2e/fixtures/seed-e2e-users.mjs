// Throwaway end-to-end test accounts. Uses the app's real password hashing so the
// UI login path is genuinely exercised. Removed again by cleanup-smoke-users.mjs.
import { PrismaClient } from '@prisma/client'
import { FEATURE_FLAGS } from '@agenthix/core'
import { hashPassword } from '../../.wasp/out/sdk/wasp/dist/auth/password.js'

const prisma = new PrismaClient()

// hq creates its default organisation at boot, but a database that was never
// booted (a fresh test database) has none, and enrolling a site needs one.
// Left in place by the cleanup script: it is not this script's to remove.
// A caller that asserts hq creates the organisation itself (the cross-app
// pairing suite) sets E2E_SEED_NO_ORG=1 to leave it out.
if (process.env.E2E_SEED_NO_ORG !== '1' && (await prisma.org.count()) === 0) {
  await prisma.org.create({ data: { name: 'My Organisation' } })
  console.log('org: created (none existed)')
}

// Every test runs as shipped (adr-0236), but the e2e suite runs against a development build, where a flag at preview is
// on with no switch. So the organisation's switches are set to production's values: every flag off. A feature's own
// specs switch it on around their group (fixtures/withFeature.ts). The Preview pass sets TEST_PREVIEW_FEATURES=1, read
// only here, to switch every flag at preview on, as an admin who tried them all would have it.
const previewOn = process.env.TEST_PREVIEW_FEATURES === '1'
const at = new Date().toISOString()
const featureSwitches = Object.fromEntries(Object.entries(FEATURE_FLAGS)
  .map(([flag, entry]) => [flag, { on: previewOn && entry.stage === 'preview', byUserId: null, at }]))
const { count } = await prisma.org.updateMany({ data: { featureSwitches } })
if (count > 0) console.log(`features: ${previewOn ? 'every flag at preview on' : "production's values"}`)

const USERS = [
  { username: 'e2e-operator', password: 'E2eOperator!2026', role: 'MEMBER' },
  { username: 'e2e-admin', password: 'E2eAdmin!2026', role: 'ADMIN' },
]

for (const { username, password, role } of USERS) {
  const existing = await prisma.authIdentity.findUnique({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: username } },
  })
  if (existing) { console.log(`${username}: already exists, skipping`); continue }
  const providerData = JSON.stringify({ hashedPassword: await hashPassword(password) })
  const user = await prisma.user.create({
    data: { auth: { create: { identities: { create: { providerName: 'username', providerUserId: username, providerData } } } } },
  })
  await prisma.userSettings.create({ data: { userId: user.id, role, config: {} } })
  console.log(`${username}: created (${role}) id=${user.id}`)
}

// As hq's setup and invitations make them (spaces spec S26a): each account's own space, and General with the admin as
// its admin and the other account as a member, so a project can be made in it.
const general = await prisma.space.upsert({
  where: { key: 'general' }, create: { name: 'General', key: 'general', kind: 'TEAM' }, update: {}, select: { id: true },
})
for (const { username, role } of USERS) {
  const identity = await prisma.authIdentity.findUnique({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: username } }, select: { auth: { select: { userId: true } } },
  })
  const userId = identity?.auth.userId
  if (!userId) continue
  await prisma.space.upsert({
    where: { personOwnerId: userId }, create: { name: 'Your space', key: `person-${userId}`, kind: 'PERSON', personOwnerId: userId }, update: {},
  })
  // The role is set on update too: an account an invitation already put in General as a member is made its admin here.
  const spaceRole = role === 'ADMIN' ? 'ADMIN' : 'MEMBER'
  await prisma.spaceMember.upsert({
    where: { spaceId_userId: { spaceId: general.id, userId } },
    create: { spaceId: general.id, userId, role: spaceRole }, update: { role: spaceRole },
  })
}
await prisma.$disconnect()
