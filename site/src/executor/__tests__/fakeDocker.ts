import type * as ChildProcess from 'node:child_process'

type Real = typeof ChildProcess
type Answered = (err: Error | null, stdout: string, stderr: string) => void

/** `node:child_process` with `answer` for Docker's command line, so that a test never reaches the machine's own. */
export function answeringDocker(real: Real, answer: (args: string[]) => string = () => ''): Real {
  const execFile = (command: string, args: string[], ...rest: unknown[]) => {
    if (command !== 'docker') return (real.execFile as unknown as (...given: unknown[]) => unknown)(command, args, ...rest)
    ;(rest.at(-1) as Answered)(null, answer(args), '')
  }
  return { ...real, execFile: execFile as unknown as Real['execFile'] }
}
