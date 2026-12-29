/**
 * The page at HQ's address while HQ is closed for an upgrade or a restore. Anyone who can open the address reads it, so
 * it names no version, machine or file, and what is known of the change beyond these words never reaches it.
 */
import { createServer, type Server } from 'node:http'
import { BRANDING } from '@agenthix/core'

/** `doing`: what happens now. `damaged`: what is on the disk could not be put back; otherwise it is whole and doesn't start. */
export type Waiting = {
  why: 'upgrade' | 'restore'
  since: string
  doing: 'backup' | 'change' | 'check' | 'back' | 'start' | 'stuck'
  damaged?: boolean
  againAt?: string
}

const WHY = ['upgrade', 'restore']
const DOING = ['backup', 'change', 'check', 'back', 'start', 'stuck']
const isTime = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v))

/** As the host service passes it, on the container's command line. */
export function parseWaiting(text: string | undefined): Waiting | null {
  let v: Partial<Waiting>
  try {
    v = JSON.parse(text ?? '') as Partial<Waiting>
  } catch {
    return null
  }
  if (!v || !WHY.includes(v.why as string) || !DOING.includes(v.doing as string) || !isTime(v.since)) return null
  return { why: v.why!, since: v.since, doing: v.doing!, ...(v.damaged === true ? { damaged: true } : {}), ...(isTime(v.againAt) ? { againAt: v.againAt } : {}) }
}

/** In the reader's own time zone once the page's script has run. */
const time = (at: string) => `<time datetime="${at}">${at.slice(11, 16)} UTC</time>`

/** The heading, then a line each; `now` is the one that changes. */
export function waitingWords(w: Waiting): { title: string; lines: string[]; now: string } {
  const since = time(w.since)
  const didNot = `The ${w.why} didn't work`
  const opens = "It opens by itself when it's ready."
  if (w.doing === 'stuck') {
    return {
      title: 'HQ stays closed for now',
      lines: [
        w.damaged ? `${didNot}, and the backup of ${since} couldn't be put back. HQ is closed so that nobody works on damaged files.`
          : `HQ has been closed since ${since} for ${w.why === 'upgrade' ? 'an upgrade' : 'a restore'}. Its files are whole, but it doesn't run as it should yet.`,
        `Fleet admins: run <code>${BRANDING.cliCommand} status</code> on HQ's machine.`,
      ],
      now: w.againAt ? `It tries again at ${time(w.againAt)}` : 'It tries again by itself',
    }
  }
  // `start`: the backup is back in place, so it still says that the change didn't work.
  if (w.doing === 'back' || w.doing === 'start') {
    return {
      title: didNot, lines: [`HQ is going back to how it was at ${since}, when everyone's work was locked.`, opens],
      now: w.doing === 'back' ? 'Now: putting the backup back' : 'Now: starting it as it was',
    }
  }
  const upgrade = w.why === 'upgrade'
  return {
    title: upgrade ? 'HQ is being upgraded' : 'HQ is going back to an earlier backup',
    lines: [`Closed since ${since}.${w.doing === 'backup' ? '' : ' It was backed up first.'}`, opens],
    now: {
      backup: 'Now: backing it up first', change: upgrade ? 'Now: putting the new version in place' : 'Now: putting it in place',
      check: upgrade ? 'Now: checking that the new version works' : 'Now: checking that it works',
    }[w.doing],
  }
}

/** The system's own colours, light or dark: HQ's own files are not here to take them from. */
const STYLE = 'html{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:1rem/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}' +
  'main{max-width:32rem;padding:2rem 1.25rem}h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}p{margin:0 0 .75rem}.now{font-weight:600}'

/** Asks again every five seconds, takes in what changed, and opens HQ once HQ is what answers. */
const SCRIPT = `const local=()=>document.querySelectorAll('time').forEach(t=>{const d=new Date(t.dateTime),n=new Date();t.textContent=d.toLocaleString([],d.toDateString()===n.toDateString()?{hour:'2-digit',minute:'2-digit'}:{weekday:'short',hour:'2-digit',minute:'2-digit'})});
let last=document.querySelector('main').innerHTML;local();
setInterval(async()=>{try{const r=await fetch(location.href,{cache:'no-store',headers:{accept:'text/html'}});if(r.ok)return location.reload();if(!r.headers.has('x-waiting'))return;
const d=new DOMParser().parseFromString(await r.text(),'text/html'),m=d.querySelector('main').innerHTML;if(m!==last){last=m;document.title=d.title;document.querySelector('main').innerHTML=m;local()}}catch{}},5000)`

export function waitingPage(w: Waiting): string {
  const { title, lines, now } = waitingWords(w)
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
    `<noscript><meta http-equiv="refresh" content="15"></noscript><style>${STYLE}</style></head><body>` +
    `<main role="status"><h1>${title}</h1><p>${lines[0]}</p><p class="now">${now}</p><p>${lines[1]}</p></main><script>${SCRIPT}</script></body></html>`
}

/** Everything is answered as "not now": a browser reads the page, and a site or a program tries again later. */
export function waitingServer(w: Waiting): Server {
  const page = waitingPage(w)
  return createServer((req, res) => {
    const html = req.method === 'GET' && (req.headers.accept ?? '').includes('text/html')
    res.writeHead(503, {
      'content-type': html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '15', 'x-waiting': w.doing,
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      connection: 'close',
    })
    res.end(html ? page : 'HQ is closed for now.\n')
    req.resume()
  })
}
