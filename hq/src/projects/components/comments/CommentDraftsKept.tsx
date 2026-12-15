import { useKeepWords } from '../../../shared/keptWords/KeptWords'
import { useTaskDrafts } from '../../commentDraft'

const LABEL = { comment: 'A comment', reply: 'A reply', edit: 'A change to a comment' }

/** Every comment being written on the task, whichever tab is open, is among the words its page keeps. */
export function CommentDraftsKept({ taskId }: { taskId: string }) {
  return <>{useTaskDrafts(taskId).map(d => <One key={d.box} box={d.box} label={LABEL[d.kind]} text={d.text} />)}</>
}

function One({ box, label, text }: { box: string; label: string; text: string }) {
  useKeepWords(box, label, text)
  return null
}
