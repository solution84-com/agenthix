import { useState } from 'react'
import { useQuery, getPins, getProjects, getConversationAgentChoices, getStartDefaults } from 'wasp/client/operations'
import type { ConversationAgentView } from '../shared/conversations/protocol'
import { NewConversationBox } from '../conversations/components/NewConversationBox'
import { TaskFirstMessage } from '../projects/components/TaskThreadSection'
import { useDock, type TaskTarget } from './DockContext'
import { DraftWhere, DraftWith } from './DockDraftRows'
import { SPACE_START, useStartPlace, type PlaceRef, type StartPlace } from './startPlace'
import { useAuth } from 'wasp/client/auth'
import type { PersonToChoose } from '../conversations/components/members/peopleToChoose'
import { listed } from '../conversations/components/parts/partsWords'
import { groupPlaces, memberProjects, SPACE_ROW, type PinRow, type PlaceRow } from './placeList'

/**
 * The draft's area (collaboration, section 3, *Starting a conversation*; spec §10): the message box at once, focused,
 * so the usual case is to type and send. Above it, *With* filled in (`getStartDefaults`: from inside a project, its
 * agent; otherwise the one talked to last; *Talk to <agent>* names its own), and *Where*, shown once an agent is in
 * *With*: the place the canvas is on, changed from its list. Choosing a place hands it to a fresh `NewConversationBox`,
 * keyed by the place so its agents are that place's; the agent in *With* stays where it is one of them. Sending goes to
 * the new conversation's address, which the shell opens in the dock.
 */
export function DockNewConversation({ here: hereRef, agentId, task, onStarted }: { here: PlaceRef; agentId: string | null; task?: TaskTarget | null; onStarted?: () => void }) {
  if (task) return <DockTaskConversation task={task} onStarted={onStarted} />
  const [selected, setSelected] = useState<PlaceRef>(hereRef)
  const [picked, setPicked] = useState<string | null>(null)
  const [agent, setAgent] = useState<ConversationAgentView | null>(null)
  const [people, setPeople] = useState<PersonToChoose[]>([])
  const [agentRemoved, setAgentRemoved] = useState(false)
  const { data: me } = useAuth()
  const hereStart = useStartPlace(hereRef)
  const start = useStartPlace(selected)
  const { data: projectData } = useQuery(getProjects)
  const { data: pinData } = useQuery(getPins)
  const defaults = useStartDefaultAgent(hereStart)
  const { data: choices, error: choicesError } = useQuery(getConversationAgentChoices, start ? { home: start.home, projectId: start.projectId } : undefined, { enabled: !!start })
  const here = hereStart && placeRowOf(hereStart)
  const projects = memberProjects(projectData ?? [])
  const groups = here ? groupPlaces(here, projects, (pinData ?? []) as PinRow[]) : []
  const wanted = picked ?? agentId ?? defaults ?? undefined
  // No agent in With: a conversation of people only, homed in the starter's own space (no Where, no model).
  const peopleOnly = agentRemoved
  const withAgent = agentRemoved ? null : agent
  const readers = [...people.map((p) => p.name), ...(withAgent ? [withAgent.name] : [])]

  return (
    <div data-testid="dock-new-conversation" className="flex min-h-0 flex-1 flex-col">
      <div className="relative shrink-0 space-y-1 border-b border-border-subtle px-4 py-2.5">
        <DraftWith
          agents={choices} agent={withAgent} people={people} me={me?.id ?? null}
          onPickAgent={(id) => { setPicked(id); setAgentRemoved(false) }}
          onRemoveAgent={() => setAgentRemoved(true)}
          onAddPerson={(p) => setPeople((held) => [...held.filter((x) => x.userId !== p.userId), p])}
          onRemovePerson={(id) => setPeople((held) => held.filter((x) => x.userId !== id))}
        />
        {/* Once an agent is in With; and where this place has no agent to talk to (or they could not be read), so the
            person can still go to another place. */}
        {start && !peopleOnly && (agent || choicesError || choices?.length === 0) && <DraftWhere start={start} groups={groups} here={here} onChoose={setSelected} />}
      </div>
      <div className="min-h-0 flex-1" />
      {start && (
        <>
          <NewConversationBox
            key={`${start.home}:${start.projectId ?? ''}`}
            home={start.home}
            projectId={start.projectId}
            basePath={peopleOnly ? SPACE_START.basePath : start.basePath}
            placeholder={peopleOnly && people.length > 0 ? `Message ${listed(people.map((p) => p.name))}…` : start.placeholder}
            noAgentsNotice={start.noAgentsNotice}
            agentId={wanted}
            onAgentChange={setAgent}
            agentInWith
            people={people.map((p) => p.userId)}
            peopleOnly={peopleOnly}
            autoFocus
            onStarted={onStarted}
          />
          {readers.length > 0 && (
            <p data-testid="draft-readers" className="-mt-3 shrink-0 px-5 pb-3 text-micro text-text-muted">Only {listed(['you', ...readers])} can read it</p>
          )}
        </>
      )}
    </div>
  )
}

/**
 * The agent *With* starts with (`getStartDefaults`). A project the person may not work in is refused there; the
 * draft then starts as it would outside one. Null until known, or when there is none: the box's own first choice.
 */
function useStartDefaultAgent(hereStart: StartPlace | null): string | null {
  const inProject = hereStart?.home === 'PROJECT' && !!hereStart.projectId
  const fromHere = useQuery(getStartDefaults, inProject ? { projectId: hereStart!.projectId } : {}, { enabled: !!hereStart })
  const fallback = useQuery(getStartDefaults, {}, { enabled: inProject && !!fromHere.error })
  return (fromHere.data ?? fallback.data)?.agentId ?? null
}

/**
 * *Talk about this task* before the task has a conversation: its first message creates it, with the task attached and
 * its agent leading, and the panel then shows it.
 */
function DockTaskConversation({ task, onStarted }: { task: TaskTarget; onStarted?: () => void }) {
  const dock = useDock()
  return (
    <div data-testid="dock-task-conversation" className="flex min-h-0 flex-1 flex-col justify-end">
      <p className="border-t border-border-subtle px-4 pt-2 text-small text-text-muted">
        About <span className="font-medium text-text-primary">{task.taskKey}</span>
        {task.agentName ? <>. <span className="font-medium text-text-primary">{task.agentName}</span> leads it.</> : '.'}
      </p>
      <div className="px-4 pb-4 pt-2">
        <TaskFirstMessage taskId={task.taskId} agentName={task.agentName} onStarted={(conversationId) => { onStarted?.(); dock?.openConversation(conversationId, null) }} />
      </div>
    </div>
  )
}

function placeRowOf(start: StartPlace): PlaceRow {
  return start.projectId ? { ref: start.ref, id: start.projectId, name: start.label } : SPACE_ROW
}
