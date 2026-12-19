import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { ChevronDown, CornerDownLeft, Maximize2, Plus, Search } from 'lucide-react'
import { useAction, useQuery, createTask, getTaskTypes } from 'wasp/client/operations'
import type { TaskTypeView } from '@agenthix/core'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_BOX, MENU_ITEM, MENU_ITEM_CHOSEN, OPENS_MENU, PLAIN_CONTROL, PlaceAvatar, PopSheet, Tooltip } from '@agenthix/ui/primitives'
import { TaskTypePill } from '@agenthix/ui/tasks'
import { pressFailureWords } from '../../../../shared/failureWords'
import { useKeepWords } from '../../../../shared/keptWords/KeptWords'
import { subtaskType, typeLike, type TypeWanted } from '../../../newTask/newTaskState'
import { useNewTaskPlaces, usePlacesFor, type NewTaskPlace } from '../../../pages/NewTaskInMenu'
import { AddExisting } from './AddExisting'
import { takesExisting, TASK, addWords, EPIC, homeOf, type AddTo } from './addTo'
import { CreateSubtask } from './CreateSubtask'

const SQUARE = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg max-sm:size-11'

/** One of the box's two choices. A press keeps the focus in the name, so the box stays in use. */
function Choose({ label, shown, options, onPick }: {
  label: string
  shown: ReactNode
  options: { id: string; chosen: boolean; words: ReactNode }[]
  onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative shrink-0" onMouseDown={e => e.preventDefault()}>
      <Tooltip label={label} side="top" disabled={open}>
        <button
          type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
          className={`inline-flex h-7 items-center gap-1 px-1.5 max-sm:h-11 ${PLAIN_CONTROL} ${OPENS_MENU}`}
        >
          {shown}<ChevronDown size={12} aria-hidden className="text-text-muted" />
        </button>
      </Tooltip>
      {open && (
        <PopSheet label={label} onClose={() => setOpen(false)} width="sm:w-64">
          {options.map(o => (
            <button key={o.id} type="button" role="menuitemradio" aria-checked={o.chosen} onClick={() => { setOpen(false); onPick(o.id) }} className={`${o.chosen ? MENU_ITEM_CHOSEN : MENU_ITEM} items-center!`}>{o.words}</button>
          ))}
        </PopSheet>
      )}
    </span>
  )
}

const tile = (p: NewTaskPlace) => <PlaceAvatar kind="project" id={p.id} name={p.name} size="xs" />

/** A type of the first project's own may not be in the one chosen next: there it is a Task. */
const typeHere = (types: readonly TaskTypeView[], wanted: TypeWanted) => typeLike(types, wanted) ?? typeLike(types, { kind: 'TASK', name: 'Task' }) ?? types[0]

/**
 * A task added by its name, under a task or due for a milestone (tasks.md T8 to T10, roadmap.md RD10b): one box, and beside
 * it Add existing and the full form. Its type and
 * project show in the box only while it is in use, already filled in, and stay as chosen for the next one. A name that
 * couldn't be added stays, with why under it.
 */
export function QuickAdd({ to, onHolds, onMade, onLeave, inUseAtFirst = false }: {
  to: AddTo
  /** Whether something is in it, or opened from it, that would be lost were it taken away. */
  onHolds?: (holds: boolean) => void
  /** The id of the one just made; none once the box is left. */
  onMade: (id?: string) => void
  /** Escape in the empty box: it was opened by a press, and closes. */
  onLeave?: () => void
  /** It was opened by a press, so it has the focus. */
  inUseAtFirst?: boolean
}) {
  const anywhere = useNewTaskPlaces(), forThat = usePlacesFor(to.kind === 'milestone' ? to.milestone.project.id : to.kind === 'parent' ? to.task.project.id : undefined)
  // Their own space isn't offered for a milestone, or under a task, others read, nor the other way (access.md A15).
  const places = takesExisting(to) ? forThat : anywhere
  const [title, setTitle] = useState('')
  const [type, setType] = useState<TypeWanted>(() => (to.kind === 'parent' ? subtaskType(to.task.type) : to.kind === 'operational' ? TASK : EPIC))
  const [picked, setProject] = useState<NewTaskPlace>()
  const home = homeOf(to)
  // Under a task it starts where the task is; on a milestone, where that is if they plan there, else the first they plan in.
  // Under No milestone by date there is no such place: one is asked for, unless there is only one.
  const project: NewTaskPlace | undefined = picked ?? (to.kind === 'milestone' ? places.find(p => p.id === home?.id) ?? places[0] ?? home : home ?? (places.length === 1 ? places[0] : undefined))
  const [inUse, setInUse] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [opened, setOpened] = useState<'details' | 'existing' | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const why = useId()
  const create = useAction(createTask)
  const { data } = useQuery(getTaskTypes, { projectId: project?.id ?? '', offered: true }, { enabled: !!project })
  // Under No milestone only what has a card there (RD7b).
  const offered = (all: readonly TaskTypeView[]) => all.filter(t => !t.archivedAt && (to.kind !== 'none' || t.kind === 'EPIC' || t.kind === 'INITIATIVE'))
  const types = offered((data ?? []) as TaskTypeView[])
  const chosen = typeHere(types, type)
  const shownType = chosen ?? type
  const typed = title.trim()

  useKeepWords('quick-add', to.kind === 'parent' ? 'The subtask’s name' : 'The name of what you were adding', title)
  const holds = title.trim() !== '' || failure !== null || opened !== null
  const tell = useRef(onHolds)
  tell.current = onHolds
  useEffect(() => tell.current?.(holds), [holds])
  useEffect(() => { if (inUseAtFirst) input.current?.focus() }, [inUseAtFirst])
  // On a phone the box grows as it is used: all of it stays in view.
  useEffect(() => { if (inUse) form.current?.scrollIntoView?.({ block: 'nearest' }) }, [inUse])

  const add = async () => {
    if (!typed || busy) return
    if (!project) {
      setFailure('Choose its project first.')
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      // Enter may come before the types of a project just chosen: it is still made as the type shown.
      const asShown = data ? chosen : typeHere(offered((await getTaskTypes({ projectId: project.id })) as TaskTypeView[]), type)
      if (to.kind === 'none' && !asShown) {
        setFailure(`${project.name} has no epics or initiatives: their types were archived.`)
        return
      }
      const made = await create({ projectId: project.id, title: typed, ...(to.kind === 'parent' ? { parentId: to.task.id } : to.kind === 'milestone' ? { milestoneId: to.milestone.id } : to.kind === 'operational' ? { operational: true } : {}), ...(asShown ? { typeId: asShown.id } : {}) })
      setTitle('')
      onMade(made.id)
    } catch (e) {
      setFailure(`It wasn’t added. ${pressFailureWords(e, 'That did not work.')}`)
    } finally {
      setBusy(false)
      input.current?.focus()
    }
  }
  const left = (e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget)) { setInUse(false); onMade() } }
  const pick = (set: () => void) => { set(); input.current?.focus() }

  return (
    <div className="@container">
      <div className="flex items-start gap-2">
        <form
          ref={form} onSubmit={(e) => { e.preventDefault(); void add() }} onFocus={() => setInUse(true)} onBlur={left} aria-busy={busy || undefined}
          className={`flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-1 rounded-lg px-1 max-sm:min-h-11 ${FIELD_BOX}`}
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 pl-2 @max-md:basis-full">
            <Plus size={14} aria-hidden className="shrink-0 text-text-muted" />
            <input
              ref={input} value={title} readOnly={busy} aria-label={addWords(to)} placeholder={addWords(to)} autoComplete="off"
              aria-invalid={failure ? true : undefined} aria-describedby={failure ? why : undefined}
              onChange={(e) => { setTitle(e.target.value); setFailure(null) }}
              onKeyDown={(e) => { if (e.key === 'Escape') { if (!title) onLeave?.(); setTitle(''); setFailure(null); e.currentTarget.blur() } }}
              className="h-8 min-w-0 flex-1 bg-transparent text-body text-text-primary outline-none placeholder:text-text-muted max-sm:h-11"
            />
          </label>
          {(inUse || typed) && (
            <>
              <Choose
                label={`Type: ${shownType.name}`} shown={<TaskTypePill name={shownType.name} kind={shownType.kind} />}
                options={types.map(t => ({ id: t.id, chosen: t.id === chosen?.id, words: <TaskTypePill name={t.name} kind={t.kind} /> }))}
                onPick={id => pick(() => { const t = types.find(x => x.id === id)!; setType({ kind: t.kind, name: t.name }) })}
              />
              <Choose
                label={project ? `Project: ${project.name}` : 'Choose its project'} shown={project ? <>{tile(project)}<span className="text-micro font-medium">{project.key}</span></> : <span className="text-small">Project</span>}
                options={places.map(p => ({ id: p.id, chosen: p.id === project?.id, words: <>{tile(p)}<span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-micro text-text-muted">{p.key}</span></> }))}
                onPick={id => pick(() => { setProject(places.find(p => p.id === id)!); setFailure(null) })}
              />
              <Tooltip label="Add" side="top">
                <button
                  type="submit" aria-label="Add" disabled={!typed || busy} onMouseDown={e => e.preventDefault()}
                  className={`ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-md max-sm:relative max-sm:mr-1 max-sm:after:absolute max-sm:after:-inset-2 ${BUTTON_PRIMARY}`}
                >
                  <CornerDownLeft size={14} aria-hidden />
                </button>
              </Tooltip>
            </>
          )}
        </form>
        {takesExisting(to) && <Tooltip label="Add existing" side="top"><button type="button" aria-label="Add existing" aria-haspopup="dialog" onClick={() => setOpened('existing')} className={`${SQUARE} ${BUTTON_SECONDARY}`}><Search size={16} aria-hidden /></button></Tooltip>}
        <Tooltip label="More details" side="top"><button type="button" aria-label="More details" aria-haspopup="dialog" onClick={() => setOpened('details')} className={`${SQUARE} ${BUTTON_SECONDARY}`}><Maximize2 size={16} aria-hidden /></button></Tooltip>
      </div>
      <p id={why} role="status" className={failure ? 'mt-1.5 text-small text-danger' : 'sr-only'}>{failure}</p>
      {opened === 'existing' && takesExisting(to) && <AddExisting to={to} onClose={() => setOpened(null)} />}
      {opened === 'details' && (project ?? places[0]) && (
        <CreateSubtask
          to={to} project={(project ?? places[0])!} start={{ title: typed, type: { kind: shownType.kind, name: shownType.name } }} onClose={() => setOpened(null)}
          onMade={(made) => { setTitle(''); setFailure(null); onMade(made.id) }}
        />
      )}
    </div>
  )
}
