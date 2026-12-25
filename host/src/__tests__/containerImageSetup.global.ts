// The images the container suite tests (`npm run test:container`), the host service's and the Fleet Console's: HOST_IMAGE
// and CONSOLE_IMAGE when they are set, else the ones the image start test builds from the working tree, under this
// checkout's own tag (scripts/images/tag.mjs), built first when missing or built from other content
// (scripts/images/start-test-all.sh). An image left from older code once failed nine tests for reasons that were not in
// the code. It says which images they are before the tests run.
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

export type Part = 'host' | 'console'
const PARTS = {
  host: { variable: 'HOST_IMAGE', whose: "the host service's image" },
  console: { variable: 'CONSOLE_IMAGE', whose: "the Fleet Console's image" },
} as const

export const builtImage = (part: Part): string =>
  execFileSync('node', ['scripts/images/tag.mjs', part], { cwd: ROOT, encoding: 'utf8' }).trim()

export type ImageDeps = {
  /** The content key the working tree's image of the part would carry. */
  contentKey: (part: Part) => string
  /** The content key an image was built with, '' when it is missing. */
  builtKey: (image: string) => string
  /** Builds and start-tests the part's image as builtImage names it; whether it did. */
  build: (part: Part) => boolean
  say: (line: string) => void
}

/** The image to test, built first when the working tree's is missing or stale. Throws when it cannot be built. */
export function chooseImage(part: Part, env: Record<string, string | undefined>, deps: ImageDeps): string {
  const { variable, whose } = PARTS[part]
  const named = env[variable]
  if (named) {
    deps.say(`host container tests: ${whose} is ${named} (${variable})`)
    return named
  }
  const built = builtImage(part)
  const key = deps.contentKey(part)
  if (deps.builtKey(built) !== key) {
    deps.say(`host container tests: building ${built} from the working tree first`)
    if (!deps.build(part)) {
      throw new Error(`${built} did not build and start (scripts/images/start-test-all.sh ${part}); set ${variable} to test another image`)
    }
  }
  deps.say(`host container tests: ${whose} is ${built}, built from the working tree (content ${key})`)
  return built
}

const machine: ImageDeps = {
  contentKey: part =>
    (JSON.parse(execFileSync('node', ['scripts/images/keys.mjs', '--worktree', '--json'], { cwd: ROOT, encoding: 'utf8' })) as Record<string, string>)[part]!,
  builtKey: image => {
    try {
      return execFileSync('docker', ['image', 'inspect', '-f', '{{index .Config.Labels "content-key"}}', image],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      return ''
    }
  },
  build: part => spawnSync('scripts/images/start-test-all.sh', [part], { cwd: ROOT, stdio: 'inherit' }).status === 0,
  say: line => console.log(line),
}

export default function setup(): void {
  // The test files run after this, in processes that take this environment.
  for (const part of ['host', 'console'] as const) process.env[PARTS[part].variable] = chooseImage(part, process.env, machine)
}
