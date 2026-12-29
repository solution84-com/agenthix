/**
 * Stands in for the first machine's host service, which alone makes the backups a project's move waits for (core's
 * cluster/moveBackups.ts): says of each that it is made, and makes none. What the host service does with an ask is
 * tested in host/.
 */
import { MOVE_BACKUPS, moveBackupFiles, parseMoveBackupAsk, type MoveBackupAnswer, type MoveBackupAsk } from '@agenthix/core'
import { first, must, run } from './cluster'

export type MoveBackups = { asked: MoveBackupAsk[]; stop: () => void }

export function answerMoveBackups(root: string): MoveBackups {
  const asked: MoveBackupAsk[] = []
  const look = () => {
    const { ok, out } = run(first, `for f in ${root}/${MOVE_BACKUPS}/*.ask.json; do [ ! -e "$f" ] || { cat "$f"; echo; }; done`)
    for (const line of ok ? out.split('\n') : []) {
      const ask = parseMoveBackupAsk(line)
      if (!ask || asked.some(a => a.id === ask.id)) continue
      const answer: MoveBackupAnswer = { id: ask.id, ok: true, at: new Date().toISOString(), keptOn: ask.from }
      const file = `${root}/${moveBackupFiles(ask.project).answer}`
      must(run(first, `cat > ${file}.new && chmod 644 ${file}.new && mv ${file}.new ${file}`, JSON.stringify(answer)), 'Not answered')
      asked.push(ask)
    }
  }
  const timer = setInterval(look, 1000)
  return { asked, stop: () => clearInterval(timer) }
}
