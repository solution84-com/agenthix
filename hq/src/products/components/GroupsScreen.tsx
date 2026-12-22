import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import { useQuery, useAction, getPrograms, getUserSettings, deleteProgram } from 'wasp/client/operations'
import { Button, ConfirmDialog, FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM, FOCUS_RING } from '@agenthix/ui/primitives'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { MoreMenu } from '../../org/components/menus'
import { FileProjectDialog } from './FileProjectDialog'
import { GroupDialog } from './GroupDialog'
import { GroupProjects } from './GroupProjects'
import { WORDS, projectsText, type Group } from './groupKinds'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'
import { NOT_FOUND_CRUMB, NotFound } from '../../notFound/NotFound'
import { noRecord } from '../../notFound/notFoundWords'

/**
 * Programs (every screen reviewed spec §3, Organisation): the list beside the one opened, which shows its projects as
 * the Projects screen's cards. On a small screen the list or the opened one, not both. Products are the product tree.
 */
export function GroupsScreen({ slug }: { slug?: string }) {
  const kind = 'program'
  const words = WORDS[kind]
  const navigate = useNavigate()
  const programs = useQuery(getPrograms)
  const { data: me } = useQuery(getUserSettings)
  const removeProgram = useAction(deleteProgram)
  const [dialog, setDialog] = useState<'new' | 'edit' | 'file' | null>(null)
  const [problem, setProblem] = useState('')
  const isAdmin = me?.role === 'ADMIN'
  const groups = (programs.data ?? []) as Group[]
  const opened = groups.find(g => g.slug === slug)
  const loading = programs.isLoading
  const read = useBackgroundRead(programs, { what: `The ${words.plural.toLowerCase()}` })
  const failed = read.failedWithoutData
  const missing = !!slug && !opened && !loading && !failed
  const [deleting, setDeleting] = useState<Group | null>(null)

  const remove = async (group: Group) => {
    setDeleting(null)
    setProblem('')
    try {
      await removeProgram({ programId: group.id })
      navigate(words.base)
    } catch (err) {
      setProblem(pressFailureWords(err, `Could not delete the ${words.one}`))
    }
  }

  const crumbs = [{ label: 'Organisation', href: '/org' }, opened || missing ? { label: words.plural, href: words.base } : { label: words.plural }, ...(opened ? [{ label: opened.name }] : missing ? [NOT_FOUND_CRUMB] : [])]
  return (
    <AppLayout breadcrumbs={crumbs}>
      <div className="grid grid-cols-1 gap-8 px-4 py-6 lg:grid-cols-[20rem_1fr] lg:px-8">
        <div className={slug ? 'hidden lg:block' : ''}>
          <div className="mb-3 flex items-center justify-between">
            <h1 className="text-h2 font-medium text-text-primary">{words.plural}</h1>
            {isAdmin && <Button leadingIcon={<Plus size={14} />} onClick={() => setDialog('new')}>New</Button>}
          </div>
          {loading && <p className="text-small text-text-muted">Loading…</p>}
          {read.nudge}
          {!loading && !failed && groups.length === 0 && <p className="text-small text-text-muted">{words.blurb}. None yet.</p>}
          <ul>
            {groups.map(g => (
              <li key={g.id} className="border-t border-border-subtle first:border-t-0">
                <Link
                  to={`${words.base}/${g.slug}`}
                  className={`flex items-center gap-3 rounded-lg px-2 py-3 ${FOCUS_RING_INSET} ${g.slug === slug ? ROW_CHOSEN : ROW_ITEM}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-body font-medium text-text-primary`}>{g.name}</div>
                    {g.description && <div className="truncate text-small text-text-muted">{g.description}</div>}
                  </div>
                  <span className="shrink-0 text-small text-text-muted">{projectsText(g._count.projects)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className={slug ? '' : 'hidden lg:block'}>
          {missing && <NotFound words={noRecord(kind, slug)} />}
          {!slug && <p className="hidden text-body text-text-muted lg:block">Choose a {words.one} to see the projects filed under it.</p>}
          {opened && (
            <>
              <Link to={words.base} className={`rounded mb-2 inline-block text-small text-link hover:underline lg:hidden ${FOCUS_RING}`}>‹ {words.plural}</Link>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-h1 font-medium text-text-primary">{opened.name}</h2>
                  {opened.description && <p className="mt-0.5 text-body text-text-secondary">Goal: {opened.description}</p>}
                  <p className="mt-0.5 text-small text-text-muted capitalize">{opened.status}</p>
                </div>
                {isAdmin && (
                  <MoreMenu items={[
                    { label: `Edit the ${words.one}`, onSelect: () => setDialog('edit') },
                    { label: `Delete the ${words.one}`, danger: true, separatorBefore: true, onSelect: () => setDeleting(opened) },
                  ]} />
                )}
              </div>
              <ShowAttention kind="alert" text={problem} title="The group was not deleted" onClose={() => setProblem('')} />
              <div className="my-4 flex flex-wrap items-center gap-3">
                <span className="text-small text-text-muted">{projectsText(opened._count.projects)} filed under it · {words.grouping}</span>
                <span className="grow" />
                {isAdmin && <Button variant="secondary" onClick={() => setDialog('file')}>File a project</Button>}
              </div>
              <GroupProjects programId={opened.id} />
            </>
          )}
        </div>
      </div>
      <GroupDialog kind={kind} open={dialog === 'new' || dialog === 'edit'} group={dialog === 'edit' ? opened : undefined} onClose={() => setDialog(null)} onSaved={s => navigate(`${words.base}/${s}`)} />
      <ConfirmDialog
        open={deleting !== null} title={`Delete the ${words.one} ${deleting?.name ?? ''}?`} description="Its projects stay, unfiled."
        confirmLabel={`Delete the ${words.one}`} destructive onCancel={() => setDeleting(null)} onConfirm={() => void remove(deleting!)}
      />
      {opened && <FileProjectDialog program={opened} open={dialog === 'file'} onClose={() => setDialog(null)} />}
    </AppLayout>
  )
}
