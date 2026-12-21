// The host service's image the container suite tests (`npm run test:container`): HOST_IMAGE when it is set, else the
// image the image start test builds from the working tree, `imgtest/host:dev`, built first when it is missing or was
// built from other content (scripts/images/start-test-all.sh). An image left from older code once failed nine tests
// for reasons that were not in the code. It says which image it is before the tests run.
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const BUILT_HOST_IMAGE = 'imgtest/host:dev'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

export type ImageDeps = {
  /** The content key the working tree's host image would carry. */
  contentKey: () => string
  /** The content key an image was built with, '' when it is missing. */
  builtKey: (image: string) => string
  /** Builds and start-tests the host image as `imgtest/host:dev`; whether it did. */
  build: () => boolean
  say: (line: string) => void
}

/** The image to test, built first when the working tree's is missing or stale. Throws when it cannot be built. */
export function chooseHostImage(env: Record<string, string | undefined>, deps: ImageDeps): string {
  if (env.HOST_IMAGE) {
    deps.say(`host container tests: the host service's image is ${env.HOST_IMAGE} (HOST_IMAGE)`)
    return env.HOST_IMAGE
  }
  const key = deps.contentKey()
  if (deps.builtKey(BUILT_HOST_IMAGE) !== key) {
    deps.say(`host container tests: building ${BUILT_HOST_IMAGE} from the working tree first`)
    if (!deps.build()) {
      throw new Error(`${BUILT_HOST_IMAGE} did not build and start (scripts/images/start-test-all.sh host); set HOST_IMAGE to test another image`)
    }
  }
  deps.say(`host container tests: the host service's image is ${BUILT_HOST_IMAGE}, built from the working tree (content ${key})`)
  return BUILT_HOST_IMAGE
}

const machine: ImageDeps = {
  contentKey: () =>
    (JSON.parse(execFileSync('node', ['scripts/images/keys.mjs', '--worktree', '--json'], { cwd: ROOT, encoding: 'utf8' })) as Record<string, string>).host!,
  builtKey: image => {
    try {
      return execFileSync('docker', ['image', 'inspect', '-f', '{{index .Config.Labels "content-key"}}', image],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      return ''
    }
  },
  build: () => spawnSync('scripts/images/start-test-all.sh', ['host'], { cwd: ROOT, stdio: 'inherit' }).status === 0,
  say: line => console.log(line),
}

export default function setup(): void {
  // The test files run after this, in processes that take this environment.
  process.env.HOST_IMAGE = chooseHostImage(process.env, machine)
}
