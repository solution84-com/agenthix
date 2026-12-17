import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER, SERVER_URL, sessionToken, callOperation } from './fixtures/auth'
import { closeRecords, database, seedConversation } from './fixtures/conversationRecords'
import { seedMemoryNote, seedSharedWork } from './fixtures/partRecords'
import { skipUnlessSeeded } from './fixtures/seeded'
import { generalSpaceId } from './fixtures/generalSpace'
import { LIVE } from './fixtures/waits'

// A conversation more than one person is in (the unit's collaboration spec, section 5, *One timeline*, and section 8):
// the message box says exactly who can read what is typed; work in a project the operator cannot access is a marked
// block for the administrator, with *Reply in* and *Share…*, and one line in place of the answer for the operator; a
// share reaches both, and one that fails posts nothing; a place lost while open leaves a line where its blocks were;
// and live voice is refused while two people are in it. Seeds its own records (no site, no model): the operator is
// added through hq's own operation, or written in as a member by fixtures/partRecords.ts.

const PRIVATE_KEY = process.env.E2E_PRIVATE_PROJECT_KEY

test.afterAll(closeRecords)

/** The e2e operator as the people-to-choose read names them (any member may read it). */
async function operatorOf(page: Page): Promise<{ id: string; name: string }> {
  const token = await sessionToken(page)
  const res = await callOperation(page, 'get-org-people-to-choose', token, { search: 'operator' })
  expect(res.ok(), await res.text()).toBe(true)
  const { json } = await res.json() as { json: { people: { id: string; name: string }[] } }
  const operator = json.people.find(p => /operator/i.test(p.name))
  expect(operator, 'the e2e operator is in the organisation').toBeTruthy()
  return operator!
}

async function sharedConversation(page: Page) {
  await signIn(page, ADMIN)
  const seeded = await seedConversation(`Parts ${Date.now()}`)
  const operator = await operatorOf(page)
  const added = await callOperation(page, 'add-conversation-member', await sessionToken(page), { conversationId: seeded.id, personId: operator.id })
  expect(added.ok(), await added.text()).toBe(true)
  return { ...seeded, operatorName: operator.name }
}

/** The e2e administrator's own session, for a change made while the page is signed in as someone else. */
async function asAdmin(name: string, args: unknown): Promise<void> {
  const login = await fetch(`${SERVER_URL}/auth/username/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ADMIN),
  })
  const { sessionId } = await login.json() as { sessionId: string }
  const res = await fetch(`${SERVER_URL}/operations/${name}`, {
    method: 'POST', headers: { Authorization: `Bearer ${sessionId}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ json: args }),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
}

const threadOf = (page: Page) => page.getByRole('complementary', { name: 'Conversation' })

test.describe('who a message goes to', () => {
  test('the box names who can read it, and offers no To: to someone who reads only the main conversation', async ({ page }) => {
    const c = await sharedConversation(page)
    await page.goto(`/chat?c=${c.id}`)
    const thread = threadOf(page)
    await expect(thread.getByText(c.text)).toBeVisible()
    // Every member, the agent included: "You, Kernel and e2e-operator can read it".
    await expect(thread.getByTestId('readers-line')).toContainText(c.operatorName)
    await expect(thread.getByTestId('readers-line')).toContainText(/^You, .+ can read it$/)
    await expect(thread.getByTestId('to-choice')).toHaveCount(0)
  })

  test('a read of the parts that does not reach hq leaves the box as today', async ({ page }) => {
    const c = await sharedConversation(page)
    await page.route('**/operations/get-conversation-parts', route => route.abort())
    await page.goto(`/chat?c=${c.id}`)
    const thread = threadOf(page)
    await expect(thread.getByText(c.text)).toBeVisible()
    await expect(thread.getByTestId('to-choice')).toHaveCount(0)
    await expect(thread.getByTestId('message-pill')).toBeVisible()
    await expect(thread.getByRole('alertdialog')).toHaveCount(0)
  })

  test('live voice is refused with two people in it; dictation is still there', async ({ page }) => {
    const c = await sharedConversation(page)
    await page.goto(`/chat?c=${c.id}`)
    const thread = threadOf(page)
    await expect(thread.getByText(c.text)).toBeVisible()
    const voice = thread.getByRole('button', { name: 'Start voice' }).first()
    await expect(voice).toHaveAttribute('aria-disabled', 'true')
    await expect(voice).toHaveAccessibleDescription(/Voice isn't available when more than one person is in a conversation/)
    await expect(thread.getByRole('button', { name: 'Dictate' })).toBeVisible()
  })
})

test.describe('work in a project not every member can access @SC-2279', () => {
  skipUnlessSeeded(test, { E2E_PRIVATE_PROJECT_KEY: PRIVATE_KEY }, 'needs a project the operator is not in: run seed-e2e-knowledge.mjs and set E2E_PRIVATE_PROJECT_KEY')

  test('the administrator reads the answer in a marked block, and Reply in sends there', async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!)
    await signIn(page, ADMIN)
    const operator = await operatorOf(page)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await expect(thread.getByText(w.request)).toBeVisible()
    const block = thread.getByTestId('part-block')
    await expect(block).toHaveCount(1)
    await expect(block).toContainText(`${w.projectName} only · you and ${w.agentName}`)
    await expect(block.getByText(w.answer)).toBeVisible()
    // The line in place of the answer is for those who cannot read it: not drawn for someone who reads the block.
    await expect(thread.getByTestId('answer-line')).toHaveCount(0)
    await expect(thread.getByTestId('to-choice')).toContainText('To: everyone')
    await block.getByRole('button', { name: `Reply in ${w.projectName}` }).click()
    await expect(thread.getByTestId('to-choice')).toContainText(`To: ${w.projectName} only`)
    await expect(thread.getByTestId('readers-line')).toContainText(`not ${operator.name}`)
  })

  test('the operator reads the request and one line in place of the answer, and is offered no To:', async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!)
    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await expect(thread.getByText(w.request)).toBeVisible()
    await expect(thread.getByTestId('answer-line')).toHaveText(w.line)
    await expect(thread.getByText(w.answer)).toHaveCount(0)
    await expect(thread.getByTestId('part-block')).toHaveCount(0)
    // The box has read the parts (it names its readers) before *To:* is counted.
    await expect(thread.getByTestId('readers-line')).toContainText('can read it')
    await expect(thread.getByTestId('to-choice')).toHaveCount(0)
  })

  test('Share… copies the answer into the main conversation after its preview, and the operator reads it', async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!)
    await signIn(page, ADMIN)
    const operator = await operatorOf(page)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    const block = thread.getByTestId('part-block')
    await block.getByRole('button', { name: 'Share…' }).first().click()
    const dialog = page.getByRole('dialog', { name: `Share from ${w.projectName} to your space` })
    await expect(dialog.getByTestId('share-preview')).toContainText(w.answer)
    await expect(dialog).toContainText(`including ${operator.name}, who can't access ${w.projectName}`)
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(dialog).toBeHidden()
    await expect(thread.getByTestId('shared-message')).toContainText(w.answer)

    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${w.conversationId}`)
    const shared = threadOf(page).getByTestId('shared-message')
    await expect(shared).toContainText(w.answer)
    await expect(shared).toContainText(`shared from ${w.projectName}`)
  })

  test('a share that does not reach hq keeps the dialog with the reason, and posts nothing', async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!)
    await signIn(page, ADMIN)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await thread.getByTestId('part-block').getByRole('button', { name: 'Share…' }).first().click()
    const dialog = page.getByRole('dialog', { name: `Share from ${w.projectName} to your space` })
    await expect(dialog.getByTestId('share-preview')).toBeVisible()
    await page.route('**/operations/share-conversation-message', route => route.abort())
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(dialog.getByTestId('share-problem')).toContainText('Nothing was shared')
    await expect(dialog).toBeVisible()
    await expect(thread.getByTestId('shared-message')).toHaveCount(0)
  })

  test("an artefact made there is shared whole: every file named in the preview, the snapshot's card in the main conversation", async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!, { artefact: true })
    await signIn(page, ADMIN)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await thread.getByRole('button', { name: `Share ${w.artefactTitle}…` }).click()
    const dialog = page.getByRole('dialog', { name: `Share from ${w.projectName} to your space` })
    await expect(dialog.getByTestId('artefact-share-files')).toContainText('index.html')
    await expect(dialog.getByTestId('artefact-share-files')).toContainText('app.js')
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(dialog).toBeHidden()

    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${w.conversationId}`)
    const shared = threadOf(page).getByTestId('shared-message')
    await expect(shared).toContainText(`shared from ${w.projectName}`)
    await expect(shared.getByTestId('artefact-card')).toContainText(w.artefactTitle!)
  })
})

test.describe('Only you @SC-2280', () => {
  test('a memory note in a block marked Only you: Use it here shares it under your name', async ({ page }) => {
    const n = await seedMemoryNote()
    await signIn(page, ADMIN)
    await page.goto(`/chat?c=${n.conversationId}`)
    const thread = threadOf(page)
    const block = thread.getByTestId('part-block')
    await expect(block).toContainText('Only you')
    await expect(block.getByTestId('memory-note')).toContainText(n.note)
    await block.getByRole('button', { name: 'Use it here' }).click()
    await expect(block.getByTestId('memory-note')).toContainText('You chose Use it here')
    await expect(thread.getByTestId('shared-message')).toContainText(n.note)

    // The operator reads the share, and nothing of the note.
    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${n.conversationId}`)
    const theirs = threadOf(page)
    await expect(theirs.getByTestId('shared-message')).toContainText(n.note)
    await expect(theirs.getByTestId('memory-note')).toHaveCount(0)
    await expect(theirs.getByTestId('part-block')).toHaveCount(0)
  })

  test('a press that does not reach hq is a line with Try again; the note stays offered, and the operator sees no sign of it', async ({ page }) => {
    const n = await seedMemoryNote()
    await signIn(page, ADMIN)
    await page.route('**/operations/answer-memory-note', route => route.abort())
    await page.goto(`/chat?c=${n.conversationId}`)
    const thread = threadOf(page)
    await thread.getByRole('button', { name: 'Use it here' }).click()
    await expect(thread.getByText('The note was not shared')).toBeVisible()
    await expect(thread.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(thread.getByRole('button', { name: 'Use it here' })).toBeVisible()
    await expect(thread.getByTestId('shared-message')).toHaveCount(0)

    await page.unroute('**/operations/answer-memory-note')
    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${n.conversationId}`)
    const theirs = threadOf(page)
    await expect(theirs.getByText(n.request)).toBeVisible()
    await expect(theirs.getByText(n.note)).toHaveCount(0)
    await expect(theirs.getByTestId('answer-line')).toHaveCount(0)
  })
})

test.describe('adding someone who cannot access the project @SC-2282', () => {
  skipUnlessSeeded(test, { E2E_PRIVATE_PROJECT_KEY: PRIVATE_KEY }, 'needs a project the operator is not in: run seed-e2e-knowledge.mjs and set E2E_PRIVATE_PROJECT_KEY')

  test("Add says what they won't see first; the newcomer reads that earlier messages aren't shown", async ({ page }) => {
    const w = await seedSharedWork(PRIVATE_KEY!, { operator: false })
    await signIn(page, ADMIN)
    const operator = await operatorOf(page)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await expect(thread.getByTestId('part-block').getByText(w.answer)).toBeVisible()
    await thread.getByRole('button', { name: 'Conversation menu' }).click()
    await thread.getByRole('menuitem', { name: 'Members' }).click()
    const panel = thread.getByTestId('members-panel')
    await panel.getByRole('button', { name: 'Add people' }).click()
    const pick = page.getByRole('dialog').filter({ has: page.getByTestId('add-person-pick') })
    await pick.getByLabel('Find someone').fill('operator')
    await pick.getByRole('list', { name: 'People' }).getByRole('button').first().click()
    const confirm = page.getByRole('dialog').filter({ has: page.getByTestId('add-person-confirm') })
    await expect(confirm).toContainText(`${operator.name} can't access ${w.projectName}. ${operator.name} won't see 1 earlier message from ${w.projectName}`)
    await confirm.getByRole('button', { name: /^Add / }).click()
    await expect(confirm).toBeHidden()

    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${w.conversationId}`)
    const theirs = threadOf(page)
    await expect(theirs.getByText(w.request)).toBeVisible()
    await expect(theirs.getByText(/earlier messages.* aren't shown to you/i)).toBeVisible()
    await expect(theirs.getByText(w.answer)).toHaveCount(0)
  })
})

test.describe('losing access to a place @SC-2279', () => {
  test("the place's blocks go at once, with a line saying why", async ({ page }) => {
    test.setTimeout(60_000)
    await signIn(page, ADMIN)
    const operator = await operatorOf(page)
    const key = Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
    const made = await callOperation(page, 'create-project', await sessionToken(page), { name: `E2E lost ${key}`, key, spaceId: await generalSpaceId() })
    expect(made.ok(), await made.text()).toBe(true)
    const project = await (database() as unknown as { project: { findUniqueOrThrow(a: object): Promise<{ id: string }> } }).project.findUniqueOrThrow({ where: { key } })
    await asAdmin('add-project-member', { projectId: project.id, userId: operator.id, role: 'MEMBER' })
    const w = await seedSharedWork(key)

    await signIn(page, MEMBER)
    await page.goto(`/chat?c=${w.conversationId}`)
    const thread = threadOf(page)
    await expect(thread.getByTestId('part-block').getByText(w.answer)).toBeVisible()
    await asAdmin('remove-project-member', { projectId: project.id, userId: operator.id, openTasks: { kind: 'wait' } })
    await expect(thread.getByTestId('lost-place')).toContainText(`You no longer have access to ${w.projectName}`, LIVE)
    await expect(thread.getByText(w.answer)).toHaveCount(0)
    await expect(thread.getByTestId('part-block')).toHaveCount(0)
  })
})
