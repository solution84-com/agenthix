/**
 * The signing check as Kubernetes asks it (ADR-0241): the host service's image, started by its third entry point as a
 * pod of the Site's cluster. Kubernetes' API sends it every pod before the pod is made, over TLS, and makes none it
 * did not allow. It holds no credential for the cluster and changes nothing in it; it reaches the registry and Sigstore
 * to check, and keeps what passed in a folder of its own.
 */
import fs from 'node:fs'
import { createServer, type ServerOptions } from 'node:https'
import { CLUSTER_PORTS } from '@agenthix/core'
import { checkSignature, cosignCli } from '../images/signatures'
import { PASSES_FOLDER, passesIn } from './passes'
import { answerReview, remembering } from './review'

/** A pod's description is well under this; Kubernetes itself stores nothing larger. */
const MOST_BYTES = 3 * 1024 * 1024
const CERTIFICATE_FOLDER = '/etc/admission'

const verify = remembering((ref, signer) => checkSignature(cosignCli, ref, signer), passesIn(PASSES_FOLDER, console.error))

const certificate = (): ServerOptions => ({
  cert: fs.readFileSync(`${CERTIFICATE_FOLDER}/tls.crt`),
  key: fs.readFileSync(`${CERTIFICATE_FOLDER}/tls.key`),
  minVersion: 'TLSv1.3',
})

const server = createServer(certificate(), (req, res) => {
  // Kubernetes adds its own wait to the address it was given (`?timeout=30s`).
  const path = req.url?.split('?')[0]
  const say = (code: number, body: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'GET' && path === '/ready') return say(200, { ready: true })
  if (req.method !== 'POST' || path !== '/images') return say(404, { error: 'not found' })
  const parts: Buffer[] = []
  let size = 0
  req.on('data', (part: Buffer) => {
    size += part.length
    if (size > MOST_BYTES) return void req.destroy()
    parts.push(part)
  })
  req.on('end', () => {
    void (async () => {
      const review = JSON.parse(Buffer.concat(parts).toString('utf8'))
      const answer = await answerReview(review, verify)
      if (!answer.response.allowed) console.log(`Refused a pod: ${answer.response.status?.message}`)
      say(200, answer)
    })().catch((err: unknown) => {
      console.error('A check failed:', err instanceof Error ? err.message : err)
      // Not an answer Kubernetes can take for a yes: it refuses the pod.
      say(500, { error: 'the check failed' })
    })
  })
})

server.listen(CLUSTER_PORTS.admission, () => console.log(`The signing check answers on ${CLUSTER_PORTS.admission}`))
process.on('SIGTERM', () => server.close(() => process.exit(0)))
