/** The few rows a run on a branch needs, in a file, so that they are there after the stand-in Site is started again. */
import fs from 'node:fs'

const FILE = `${process.env.SITE_ROOT}/run/rows.json`
type Row = Record<string, unknown>
const read = (): Row[] => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) as Row[] : [])
const matches = (row: Row, where: Row = {}) => Object.entries(where).every(([key, want]) =>
  (want !== null && typeof want === 'object' ? (row[key] ?? null) !== null : (row[key] ?? null) === want))
const change = async (where: Row, data: Row) => {
  const rows = read()
  const found = rows.filter(r => matches(r, where))
  for (const r of found) Object.assign(r, data)
  fs.writeFileSync(`${FILE}.new`, JSON.stringify(rows))
  fs.renameSync(`${FILE}.new`, FILE)
  return found
}
const find = async (where?: Row) => read().find(r => matches(r, where)) ?? null
const workspace = { id: 'w1', name: 'app', ownerType: 'project', ownerId: 'p1' }

export const prisma = {
  workspace: { findFirst: async () => workspace, findUnique: async () => workspace, findMany: async () => [workspace] },
  repoAttachment: { findUnique: async () => null, findFirst: async () => null, findMany: async () => [] },
  branchCopy: {
    findUnique: ({ where }: { where: Row }) => find(where),
    findUniqueOrThrow: async ({ where }: { where: Row }) => (await find(where))!,
    findMany: async ({ where }: { where?: Row } = {}) => read().filter(r => matches(r, where)),
    create: async ({ data }: { data: Row }) => {
      fs.writeFileSync(FILE, JSON.stringify([...read(), { backPending: false, ...data }]))
      return data
    },
    update: async ({ where, data }: { where: Row; data: Row }) => (await change(where, data))[0],
    updateMany: async ({ where, data }: { where: Row; data: Row }) => ({ count: (await change(where, data)).length }),
  },
}
