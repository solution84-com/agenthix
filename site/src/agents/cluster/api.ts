/**
 * The Site's calls to its cluster's Kubernetes API (ADR-0241): requests with JSON bodies, and the WebSocket a command
 * in a pod runs over. In a pod, the address, the authority and the token are what Kubernetes puts there for the Site's
 * account. Written here because the few calls we make don't justify a client library.
 */
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import WebSocket from 'ws'

export type ClusterAddress = {
  /** `https://<host>:<port>`. */
  url: string
  /** The authority that signed the API's certificate, in PEM. */
  authority?: string
  /** Read at each call: Kubernetes replaces a pod's token while it runs. */
  token(): string
}

export const ACCOUNT_FOLDER = '/var/run/secrets/kubernetes.io/serviceaccount'

/** The cluster this process is a pod of. */
export function ownCluster(): ClusterAddress {
  const { KUBERNETES_SERVICE_HOST: host, KUBERNETES_SERVICE_PORT: port } = process.env
  if (!host || !port) throw new Error('This site is not running in a cluster.')
  return {
    url: `https://${host.includes(':') ? `[${host}]` : host}:${port}`,
    authority: fs.readFileSync(`${ACCOUNT_FOLDER}/ca.crt`, 'utf8'),
    token: () => fs.readFileSync(`${ACCOUNT_FOLDER}/token`, 'utf8').trim(),
  }
}

/** The API's own refusal, by its HTTP status: 404 for what is not there. */
export class ClusterError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'ClusterError'
  }
}

/** What the API says of a refusal or a finished command. */
export type Status = { status?: string; message?: string; reason?: string; details?: { causes?: { reason?: string; message?: string }[] } }

const FIELD_MANAGER = 'agenthix-site'
const DEFAULT_TIMEOUT_MS = 30_000
/** The newest exec protocol: it can say that a command's input has ended. */
const EXEC_PROTOCOL = 'v5.channel.k8s.io'

export type ClusterApi = {
  call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, ask?: { body?: object; timeoutMs?: number }): Promise<T>
  /** Makes an object, or makes one that is there equal to it (server-side apply). */
  apply(path: string, object: object, timeoutMs?: number): Promise<void>
  socket(path: string): WebSocket
}

export function clusterApi(cluster: ClusterAddress): ClusterApi {
  const secure = new URL(cluster.url).protocol === 'https:'
  const agent = secure ? new https.Agent({ ca: cluster.authority }) : new http.Agent()
  const headers = () => ({ authorization: `Bearer ${cluster.token()}` })

  function send<T>(method: string, path: string, body: object | undefined, type: string, timeoutMs: number): Promise<T> {
    const asked = body && JSON.stringify(body)
    return new Promise((resolve, reject) => {
      const request = (secure ? https : http).request(cluster.url + path, {
        method, agent, signal: AbortSignal.timeout(timeoutMs),
        // With its length: Node leaves that out for DELETE, and the cluster then reads no body.
        headers: { ...headers(), accept: 'application/json', ...(asked ? { 'content-type': type, 'content-length': Buffer.byteLength(asked) } : {}) },
      }, response => {
        const parts: Buffer[] = []
        response.on('data', (part: Buffer) => parts.push(part))
        response.on('error', reject)
        response.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8')
          const status = response.statusCode ?? 0
          let answer: unknown
          try { answer = JSON.parse(text) } catch { answer = null }
          if (status >= 200 && status < 300 && answer !== null) return resolve(answer as T)
          reject(new ClusterError(status, (answer as Status | null)?.message ?? `The cluster answered ${status}`))
        })
      })
      request.on('error', err => reject(err.name === 'AbortError' || err.name === 'TimeoutError' ? new Error(`The cluster did not answer within ${timeoutMs / 1000} seconds`) : err))
      request.end(asked)
    })
  }

  return {
    call: (method, path, { body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) => send(method, path, body, 'application/json', timeoutMs),
    apply: async (path, object, timeoutMs = DEFAULT_TIMEOUT_MS) => {
      await send('PATCH', `${path}?fieldManager=${FIELD_MANAGER}&force=true`, object, 'application/apply-patch+yaml', timeoutMs)
    },
    socket: path => new WebSocket(cluster.url.replace(/^http/, 'ws') + path, EXEC_PROTOCOL, {
      headers: headers(), ca: cluster.authority, handshakeTimeout: DEFAULT_TIMEOUT_MS, perMessageDeflate: false,
    }),
  }
}
