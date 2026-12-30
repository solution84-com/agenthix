// The install test's hourly backups (`install.mjs --two`): the second machine is lost and its project restored on the
// first one, and later the whole installation comes back from the copy the second machine kept, by its recovery key.
import * as machines from './machines.mjs'

const say = line => console.log(`[hourly backups] ${line}`)
const RECORD = '/root/.agenthix/backups/hourly/record.json'
const MANY = 20_000

/** What the first machine remembers of them. */
export const record = first => JSON.parse(machines.sh(first, `cat ${RECORD} 2>/dev/null || echo '{"projects":{},"site":{"backups":[]}}'`))
/** When the newest whole backup of a project was taken; of the first machine itself without an id. */
export const newest = (record, id) => (id === undefined ? record.site : record.projects[id])?.backups.map(b => b.at).sort().at(-1) ?? null

export async function until(what, seconds, test, everyMs = 1000) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const got = await test()
    if (got) return got
    if (Date.now() > end) throw new Error(`${what} did not happen within ${seconds} seconds`)
    await new Promise(r => setTimeout(r, everyMs))
  }
}

/** The next look takes every backup again, as at the start of an hour. */
const forgetHour = first => machines.sh(first, `docker exec agenthix-host node -e "const fs = require('fs'), f = '/state/backups/hourly/record.json', r = JSON.parse(fs.readFileSync(f)); delete r.triedHour; fs.writeFileSync(f + '.test', JSON.stringify(r)); fs.renameSync(f + '.test', f)"`)

/**
 * The first backups, which come by themselves once the second has joined; one that failed is tried again after ten
 * minutes. Then a whole hour's, which includes the second machine: the hour is begun again, once, where its backups
 * were taken before that machine was ready, since the next hour would come too late here.
 */
export async function firstOnes(first, node) {
  const seen = err => { throw new Error(`${err.message}: ${JSON.stringify(record(first))}`) }
  const { projects, site } = await until('The first backups by themselves', 900, () => {
    const now = record(first)
    return now.triedHour && newest(now) && Object.keys(now.projects).every(id => newest(now, id)) && now
  }).catch(seen)
  say(`taken by themselves: ${Object.keys(projects).length} project(s), and the first machine's own part, kept on ${site.backups.at(-1).keptOn}`)
  const begunAgain = !record(first).allAt?.[node]
  if (begunAgain) forgetHour(first)
  const { allAt } = await until("An hour's backups of both machines", 300, () => { const now = record(first); return now.allAt?.[node] && now }).catch(seen)
  say(`an hour's, ${begunAgain ? 'begun again for the machine that joined during it' : 'by themselves'}: every project on ${Object.keys(allAt).join(' and ')}`)
}

/** Asked for as the Site asks after a push from a Computer. Gives how long it took once it began. */
async function atOnce(first, second, folder, id) {
  const before = newest(record(first), id)
  machines.sh(second, `cd ${folder} && install -d -o 1001 -g 1001 run run/back-up-soon && touch run/back-up-soon/${id}`)
  const at = await until('A project backed up at once', 600, () => { const now = newest(record(first), id); return now !== before && now })
  return Math.round((Date.now() - Date.parse(at)) / 1000)
}

/**
 * The machine loses its power while it is home to a project, which is restored on the first machine; then it comes back.
 * @param {{ first: string, second: { name: string }, file: string, find: string, step(name: string): Promise<void>, ready(): Promise<unknown> }} ask
 */
export async function lostMachine({ first, second, file, find, step, ready }) {
  const there = script => machines.sh(second.name, script)
  const at = there(`find /root/.agenthix -xdev -name ${file} -path '*/projects/*' | head -1`)
  const [, folder, id] = /^(.*)\/projects\/([^/]+)\//.exec(at) ?? []
  if (!id) throw new Error(`The project's file is not where a project's are: ${at}`)
  const many = `${folder}/projects/${id}/many-files`
  there(`mkdir -p ${many} && cd ${many} && for i in $(seq ${MANY}); do head -c 4000 /dev/urandom > $i; done; chown -R 1001:1001 ${many}; sync`)
  say(`the project alone, with ${MANY} new files read from the other machine: ${await atOnce(first, second.name, folder, id)} seconds; again with nothing changed: ${await atOnce(first, second.name, folder, id)} seconds`)

  say('the machine loses its power')
  machines.powerCut(second.name)
  const from = Date.now()
  await step('restoreLost')
  if (machines.sh(first, find) !== 'of-this-project') throw new Error('The project was not restored on the first machine')
  const files = machines.sh(first, `find /root/.agenthix -xdev -path '*/projects/${id}/many-files/*' | wc -l`)
  if (Number(files) !== MANY) throw new Error(`${files} of the project's ${MANY} files were restored`)
  say(`its project was restored ${Math.round((Date.now() - from) / 1000)} seconds after, the time to notice included`)
  await step('workAgain')
  say('an agent works on it again, on the first machine')

  machines.start(second)
  await ready()
  // Set aside, never removed: it may have work from after the backup.
  const where = () => machines.sh(second.name, `find /root/.agenthix -xdev -name ${file} -not -path '*/arriving/*'`).split('\n').filter(Boolean)
  await until('The copy on the machine that came back being set aside', 600, () => { const now = where(); return now.length === 1 && now[0].includes(`/older-copies/${id}-`) }, 5000)
  say('the machine is back, and its old copy of the project is kept as an older one')
}

/** The first machine's backup, taken now, as the second one keeps it: its key, and its folder there. */
export async function keptCopy(first, second) {
  const answers = machines.sh(first, 'docker exec -i agenthix-host agenthix backup recovery-key', { input: 'n\ny\n' })
  const key = /Key: (.+)/.exec(answers)?.[1]?.trim()
  if (!key) throw new Error('No recovery key was shown')
  const asked = new Date().toISOString()
  forgetHour(first)
  await until('An hourly backup of the first machine', 600, () => newest(record(first)) > asked)
  const folder = machines.sh(second, `find /root/.agenthix -xdev -type d -path '*/kept-backups/*-1' | head -1`)
  if (!folder) throw new Error(`The second machine keeps no backup of the first machine`)
  return { key, folder }
}
