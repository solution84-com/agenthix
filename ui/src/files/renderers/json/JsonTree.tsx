import { useState } from 'react'

/** A node's children are drawn this many at a time, so a huge array never mounts thousands of rows at once. */
const PAGE = 200

const isBranch = (v: unknown): v is object => typeof v === 'object' && v !== null

export function describeJson(value: unknown): string {
  if (Array.isArray(value)) return `array, ${value.length.toLocaleString('en-GB')} ${value.length === 1 ? 'item' : 'items'}`
  if (isBranch(value)) {
    const n = Object.keys(value).length
    return `object, ${n.toLocaleString('en-GB')} ${n === 1 ? 'key' : 'keys'}`
  }
  return typeof value === 'string' ? 'string' : value === null ? 'null' : typeof value
}

function Leaf({ value }: { value: unknown }) {
  if (typeof value === 'string') return <span className="break-words text-syntax-string">{JSON.stringify(value)}</span>
  if (typeof value === 'number') return <span className="text-syntax-number">{String(value)}</span>
  return <span className="text-syntax-keyword">{String(value)}</span>
}

const PREVIEW_FIELDS = 2
/** How many of a record's fields are looked at for scalar ones, so a record of thousands of keys costs no more to fold. */
const PREVIEW_SCAN = 50
const PREVIEW_KEY_MAX = 24
const PREVIEW_VALUE_MAX = 40

type Scalar = string | number | boolean | null
type PreviewField = { key: string | null; value: Scalar }

const isScalar = (v: unknown): v is Scalar => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'

/** `text` cut to `max` UTF-16 units without splitting a surrogate pair; whether it was cut is the caller's to see. */
function cutText(text: string, max: number): string {
  if (text.length <= max) return text
  const end = text.charCodeAt(max - 1) >= 0xd800 && text.charCodeAt(max - 1) <= 0xdbff ? max - 1 : max
  return text.slice(0, end)
}

/** The first one or two scalar fields of a folded record, whatever they are called; none when it has none among its first 50. */
export function previewOf(value: object): PreviewField[] {
  const found: PreviewField[] = []
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length && i < PREVIEW_SCAN && found.length < PREVIEW_FIELDS; i++) {
      if (isScalar(value[i])) found.push({ key: null, value: value[i] })
    }
    return found
  }
  let scanned = 0
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue
    if (scanned++ >= PREVIEW_SCAN || found.length >= PREVIEW_FIELDS) break
    const v = (value as Record<string, unknown>)[key]
    if (isScalar(v)) found.push({ key, value: v })
  }
  return found
}

function previewKey(key: string): string {
  return key.length > PREVIEW_KEY_MAX ? `${cutText(key, PREVIEW_KEY_MAX)}…` : key
}

/** A scalar for the folded line: a long string is cut, with its quotes and escapes kept whole. */
function PreviewValue({ value }: { value: Scalar }) {
  if (typeof value === 'string' && value.length > PREVIEW_VALUE_MAX) {
    return <span className="text-syntax-string">{`${JSON.stringify(cutText(value, PREVIEW_VALUE_MAX)).slice(0, -1)}…"`}</span>
  }
  return <Leaf value={value} />
}

/** What the folded line says in words, for a screen reader: the fields as `name value`, a string between quotes. */
function previewWords(fields: PreviewField[]): string {
  return fields.map(f => `${f.key === null ? '' : `${previewKey(f.key)} `}${typeof f.value === 'string' ? JSON.stringify(cutText(f.value, PREVIEW_VALUE_MAX)) : String(f.value)}`).join(', ')
}

function summary(value: object): string {
  if (Array.isArray(value)) return `[${value.length}]`
  return `{${Object.keys(value).length}}`
}

/** The attribute each drawn key carries: its path in the tree, as a comment names it (`orders[3].total`). */
export const JSON_PATH_ATTR = 'data-json-path'

function childPath(path: string, key: string, inArray: boolean): string {
  if (inArray) return `${path}[${key}]`
  if (/^[A-Za-z_$][\w$-]*$/.test(key)) return path ? `${path}.${key}` : key
  return `${path}[${JSON.stringify(key)}]`
}

function entriesOf(value: object): [string, unknown][] {
  return Array.isArray(value) ? value.map((v, i) => [String(i), v]) : Object.entries(value)
}

function Node({ name, value, open: startOpen, path = '' }: { name?: string; value: unknown; open: boolean; path?: string }) {
  const [open, setOpen] = useState(startOpen)
  const [shown, setShown] = useState(PAGE)
  const label = name === undefined ? null : <span className="text-syntax-attr">{name}: </span>
  if (!isBranch(value)) {
    return <div role="treeitem" aria-selected="false" {...{ [JSON_PATH_ATTR]: path }} className="py-0.5 pl-5">{label}<Leaf value={value} /></div>
  }
  const preview = open ? [] : previewOf(value)
  const total = Array.isArray(value) ? value.length : Object.keys(value).length
  return (
    <div role="treeitem" aria-selected="false" aria-expanded={open} {...(path ? { [JSON_PATH_ATTR]: path } : {})}>
      <button
        type="button" onClick={() => setOpen(!open)} aria-label={`${name ?? 'root'} ${summary(value)}${preview.length ? `, ${previewWords(preview)}` : ''}`}
        className="flex items-baseline gap-1.5 rounded-sm py-0.5 text-left hover:bg-selected"
      >
        <span aria-hidden className="w-3.5 text-text-muted">{open ? '▾' : '▸'}</span>
        <span className="shrink-0">{label}<span className="text-text-muted">{summary(value)}</span></span>
        {preview.length > 0 && (
          <span className="min-w-0 truncate" aria-hidden>
            {preview.map((f, i) => (
              <span key={i}>
                {i > 0 && <span className="text-text-muted"> · </span>}
                {f.key !== null && <span className="text-syntax-attr">{previewKey(f.key)}: </span>}
                <PreviewValue value={f.value} />
              </span>
            ))}
          </span>
        )}
      </button>
      {open && (
        <div role="group" className="ml-1.5 border-l border-border-subtle pl-3">
          {entriesOf(value).slice(0, shown).map(([key, child]) => <Node key={key} name={key} value={child} open={false} path={childPath(path, key, Array.isArray(value))} />)}
          {total > shown && (
            <button type="button" onClick={() => setShown(shown + PAGE)} className="py-0.5 pl-5 text-text-secondary hover:text-text-primary">
              Show {Math.min(PAGE, total - shown).toLocaleString('en-GB')} more of {(total - shown).toLocaleString('en-GB')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** JSON as a tree, folded below the first level. Every fold is a button, so the keyboard reaches it. Values are text. */
export function JsonTree({ value }: { value: unknown }) {
  return (
    <div role="tree" aria-label="JSON" className="font-mono text-small text-text-primary">
      <Node value={value} open />
    </div>
  )
}
