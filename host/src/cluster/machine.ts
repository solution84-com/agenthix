/**
 * How the host service runs a command on the machine itself, which a cluster needs and a container can't do: K3s is a
 * system service there. A short-lived container of the host service's own image enters the machine's first process. It
 * takes no right the host service lacked: whoever holds the Docker socket can already start such a container. Like every
 * other call to Docker, each is one of the host service's own, and no request carries a word through to it.
 */
import { createHash } from 'node:crypto'
import { parseReference } from '../images/published'
import { DockerError, type DockerRunner, type RunOptions, type RunResult, type StreamRunner } from '../docker/docker'

export type HeldImage = { id: string; toolsKey: string }

/** Which build of each image the cluster was given. In K3s's own folder, so it goes when K3s does. */
const GIVEN = '/var/lib/rancher/k3s/agenthix-images'

export class Machine {
  private image: string | null = null

  constructor(private readonly docker: DockerRunner, private readonly stream: StreamRunner, private readonly hostContainer: string) {}

  private async ownImage(): Promise<string> {
    if (!this.image) {
      const args = ['container', 'inspect', '--format', '{{.Image}}', this.hostContainer]
      const r = await this.docker(args, { timeoutMs: 30_000 })
      if (r.code !== 0) throw new DockerError(args, r)
      this.image = r.stdout.trim()
    }
    return this.image
  }

  /** Docker's arguments for `command` on the machine. */
  async args(command: readonly string[]): Promise<string[]> {
    return [
      'run', '--rm', '-i', '--pull', 'never', '--privileged', '--pid', 'host', '--network', 'none', '--entrypoint', 'nsenter', await this.ownImage(),
      '-t', '1', '-m', '-u', '-i', '-n', '-p', '--', ...command,
    ]
  }

  async run(command: readonly string[], options: RunOptions = {}): Promise<RunResult> {
    return this.docker(await this.args(command), { timeoutMs: 60_000, ...options })
  }

  async ok(command: readonly string[], options?: RunOptions): Promise<string> {
    const r = await this.run(command, options)
    if (r.code !== 0) throw new Error(`${command.slice(0, 4).join(' ')} failed on this machine: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`)
    return r.stdout
  }

  /** Fixed text for the machine's shell; what differs is given as its arguments, never written into it. */
  async script(text: string, args: readonly string[] = [], options?: RunOptions): Promise<string> {
    const r = await this.run(['sh', '-ec', text, 'agenthix', ...args], options)
    // What it said, without the script: people read this.
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ') || `a step on this machine ended with ${r.code}`)
    return r.stdout
  }

  /** Docker's id for an image, and the label hq compares executor images by; null when Docker has none of that name. */
  async imageHere(ref: string): Promise<HeldImage | null> {
    const r = await this.docker(['image', 'inspect', '--format', '{{.Id}} {{index .Config.Labels "tools-stage-key"}}', ref], { timeoutMs: 60_000 })
    if (r.code !== 0) return null
    const [id = '', toolsKey = ''] = r.stdout.trim().split(' ')
    return { id, toolsKey }
  }

  /**
   * An image in the cluster's own store. A published one is fetched by the content its signature covers; one built here
   * is copied from Docker's, again only when the name has come to mean another image.
   */
  async giveImage(ref: string, here: HeldImage | null): Promise<void> {
    const mark = `${GIVEN}/${createHash('sha256').update(ref).digest('hex')}`
    const published = parseReference(ref).digest !== null
    const held = await this.run(['sh', '-c', 'k3s crictl inspecti -q "$1" >/dev/null 2>&1 && { [ -z "$3" ] || [ "$(cat "$2" 2>/dev/null)" = "$3" ]; }', 'agenthix', ref, mark, published ? '' : here?.id ?? 'none'])
    if (held.code === 0) return
    if (published) return void await this.ok(['k3s', 'crictl', 'pull', ref], { timeoutMs: 30 * 60_000 })
    await this.loadImage(ref)
    await this.script('mkdir -p "$(dirname "$1")"; printf %s "$2" > "$1"', [mark, here?.id ?? ''])
  }

  private async loadImage(ref: string): Promise<void> {
    const saved = this.stream(['save', ref])
    const loaded = this.stream(await this.args(['k3s', 'ctr', '-n', 'k8s.io', 'images', 'import', '-']), saved.stdout)
    for await (const _ of loaded.stdout) { /* read, so that it doesn't block */ }
    for (const r of [await saved.done, await loaded.done]) if (r.code !== 0) throw new Error(`The image ${ref} could not be given to the cluster: ${r.stderr.trim().split('\n').pop()}`)
  }
}
