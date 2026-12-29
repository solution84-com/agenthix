import { describe, expect, it } from 'vitest'
import { DockerStreams, WRITE_SCRIPT, type DockerRunner } from '../docker'
import { mountArg } from '../mountArg'

describe('the --mount argument', () => {
  it('quotes a path that holds a comma or a quote, as Docker reads it, and leaves a plain one alone', () => {
    expect(mountArg({ type: 'bind', source: '/home/sam/state', destination: '/folder', readOnly: true })).toBe('type=bind,src=/home/sam/state,dst=/folder,readonly')
    expect(mountArg({ type: 'bind', source: '/home/sam/a,b', destination: '/folder', readOnly: false })).toBe('type=bind,"src=/home/sam/a,b",dst=/folder')
    expect(mountArg({ type: 'bind', source: '/home/"sam"', destination: '/folder', readOnly: false })).toBe('type=bind,"src=/home/""sam""",dst=/folder')
  })

  it("is what the backup's helper container reads and writes the state folder through", async () => {
    const args: string[][] = []
    const run: DockerRunner = async () => ({ code: 0, stdout: 'sha256:img\n', stderr: '' })
    const streams = new DockerStreams(run, a => {
      args.push(a)
      return { stdout: (async function* () { /* nothing */ })(), done: Promise.resolve({ code: 0, stdout: '', stderr: '' }), kill: () => {} }
    }, 'agenthix-host')
    for await (const _ of streams.readFolder({ machinePath: '/srv/a,b' })) { /* nothing */ }
    await streams.writeFolder({ machinePath: '/srv/a,b' }, (async function* () { /* nothing */ })())
    await streams.writeFolder({ machinePath: '/srv/a,b', keep: 'older-copies' }, (async function* () { /* nothing */ })())
    expect(args.pop()!.join(' ')).toContain('find /folder -mindepth 1 -maxdepth 1 ! -name older-copies -exec rm -rf -- {} + && tar')
    expect(args.map(a => a[a.indexOf('--mount') + 1])).toEqual(['type=bind,"src=/srv/a,b",dst=/folder,readonly', 'type=bind,"src=/srv/a,b",dst=/folder'])
  })
})

describe("a copy written to the backup location's folder", () => {
  it('clears its temporary file when it fails or is stopped, and one a killed run left', () => {
    expect(WRITE_SCRIPT).toContain(`rm -f "$p"; trap 'rm -f "$p"' EXIT INT TERM`)
    expect(WRITE_SCRIPT).toContain('cat > "$p" && mv "$p" "/location/$1"')
  })

  it('runs as that script, with the name as an argument and not in the script', async () => {
    const args: string[][] = []
    const run: DockerRunner = async () => ({ code: 0, stdout: 'sha256:img\n', stderr: '' })
    const streams = new DockerStreams(run, a => {
      args.push(a)
      return { stdout: (async function* () { /* nothing */ })(), done: Promise.resolve({ code: 0, stdout: '', stderr: '' }), kill: () => {} }
    }, 'agenthix-host')
    await streams.write('/mnt/nas', 'b1', (async function* () { /* nothing */ })())
    expect(args[0]).toContain(WRITE_SCRIPT)
    expect(args[0].slice(-2)).toEqual(['write', 'b1'])
  })
})

describe('a restic command', () => {
  it.each([
    ['is restic itself, with its arguments', undefined, ['--entrypoint', 'restic', 'sha256:img', 'backup', '--', '/files/a; b']],
    ["is a script of the image's shell, which is given them and holds none of them", 'for its; do :; done', ['--entrypoint', 'sh', 'sha256:img', '-c', 'for its; do :; done', 'restic', 'backup', '--', '/files/a; b']],
  ])('%s', async (_, script, last) => {
    const args: string[][] = []
    const streams = new DockerStreams(async () => ({ code: 0, stdout: 'sha256:img\n', stderr: '' }), (a) => {
      args.push(a)
      return { stdout: (async function* () { /* nothing */ })(), done: Promise.resolve({ code: 0, stdout: '', stderr: '' }), kill: () => {} }
    }, 'agenthix-host')
    await streams.restic({ mounts: [], args: ['backup', '--', '/files/a; b'], ...(script ? { script } : {}) })
    expect(args[0]!.slice(args[0]!.indexOf('--entrypoint'))).toEqual(last)
  })
})

describe('a restic command that is stopped', () => {
  it('has its container removed before the command that started it is ended, and fails with the reason', async () => {
    const did: string[] = []
    let end = () => {}
    const ended = new Promise<void>(resolve => { end = resolve })
    const run: DockerRunner = async (a) => { did.push(a.slice(0, 2).join(' ')); return { code: 0, stdout: 'sha256:img\n', stderr: '' } }
    const streams = new DockerStreams(run, (a) => {
      did.push(a[a.indexOf('--name') + 1]!.replace(/[0-9a-f-]{36}$/, 'id'))
      return { stdout: (async function* () { await ended })(), done: ended.then(() => ({ code: 137, stdout: '', stderr: '' })), kill: () => { did.push('kill'); end() } }
    }, 'agenthix-host')
    const stop = new AbortController()
    const call = streams.restic({ mounts: [], args: ['init'] }, undefined, stop.signal)
    setTimeout(() => stop.abort(new Error('agenthix-2 stopped answering')), 10)
    await expect(call).rejects.toThrow('agenthix-2 stopped answering')
    expect(did).toEqual(['container inspect', 'agenthix-host-restic-id', 'rm --force', 'kill'])
  })
})

it("ends the restic containers of its own that a host service which stopped left running, and no other's", async () => {
  const did: string[][] = []
  const run: DockerRunner = async (a) => {
    did.push(a)
    return { code: 0, stdout: 'agenthix-host-restic-1\nagenthix-host\nother-host-restic-3\nagenthix-host-restic-2\n', stderr: '' }
  }
  await new DockerStreams(run, () => { throw new Error('not used') }, 'agenthix-host').endRestic()
  expect(did.slice(1)).toEqual([['rm', '--force', 'agenthix-host-restic-1', 'agenthix-host-restic-2']])
})
