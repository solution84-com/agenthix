/**
 * What the project lets its Computers have, kept for whoever works here: every command of an agent has it (tools.mjs).
 * A secret that is a file, or could be no variable, is a file here too, and its variable says where. All of it goes with
 * this Computer's disk.
 */
import fs from 'node:fs'
import path from 'node:path'

export function furnish({ name, variables, secrets }, { home, uid, gid }) {
  const own = path.join(home, '.agenthix')
  const files = path.join(own, 'secrets')
  const keep = (file, value) => {
    fs.writeFileSync(file, value, { mode: 0o600 })
    fs.chownSync(file, uid, gid)
  }
  fs.mkdirSync(files, { recursive: true, mode: 0o700 })
  for (const folder of [own, files]) fs.chownSync(folder, uid, gid)
  const env = { ...variables }
  for (const secret of secrets) {
    const value = Buffer.from(secret.base64, 'base64')
    const isFile = secret.file || value.includes(0)
    const file = path.join(files, secret.name)
    if (isFile) keep(file, value)
    env[secret.name] = isFile ? file : value.toString('utf8')
  }
  keep(path.join(own, 'environment.json'), JSON.stringify(env))
  console.log(`It has the environment ${JSON.stringify(name)}`)
}
