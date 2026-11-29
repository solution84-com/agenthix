import { test, expect, type Page } from '@playwright/test'
import { ARTEFACT_WRAPPER_FRAME_SANDBOX } from '@agenthix/core'
import { signIn, ADMIN } from './fixtures/auth'
import { REPLY } from './fixtures/standInModel'
import { skipUnlessSeeded } from './fixtures/seeded'
import { answerOperation, conversationIdOf, dockThread, startConversation } from './fixtures/conversationFiles'
import {
  artefactAddress, closeRecords, pageFiles, projectByKey, seedArtefact, seedConversation, type ArtefactSeed,
} from './fixtures/conversationRecords'

/**
 * Artefacts (artefacts spec, *Screens*; adr-0201): what an agent made to show a conversation's people. No model and no
 * site is needed to show one: `fixtures/conversationRecords.ts` writes the conversation, the artefact's record and its
 * files into hq's database and conversation store exactly as a publish leaves them. Drawing a page needs hq's relay and
 * the files address (scripts/dev/relay.sh), as `filesFrame.spec.ts` does; Copy to…'s folder picker and copy reach the
 * site holding the administrator's own space; the dock's live check talks on the stand-in model.
 */
test.describe.configure({ mode: 'default' })
test.afterAll(closeRecords)

const PAGE = (title: string): ArtefactSeed => ({ title, kind: 'page', entry: 'index.html', files: pageFiles(title) })
const NOTES = (title: string, over: Partial<ArtefactSeed> = {}): ArtefactSeed =>
  ({ title, kind: 'document', entry: 'notes.md', files: { 'notes.md': `# ${title}\n\nWritten by the end-to-end run.\n` }, ...over })
const unique = (stem: string) => `${stem} ${Date.now().toString(36)}`
// A project the administrator is in (seed-e2e-knowledge.mjs), for a record of two places.
const KNOWLEDGE_PROJECT_KEY = process.env.E2E_KNOWLEDGE_PROJECT_KEY

const layer = (page: Page) => page.getByTestId('artefact-layer')
const bar = (page: Page) => page.getByTestId('artefact-bar')
const chatButton = (page: Page) => bar(page).getByRole('button', { name: /^Chat/ })

/** A conversation of the administrator's own with one artefact in it, opened in the dock. */
async function conversationWith(page: Page, seeds: ArtefactSeed[]) {
  const conversation = await seedConversation(unique('E2E artefacts'))
  const ids = []
  for (const seed of seeds) ids.push(await seedArtefact(conversation.id, seed))
  await signIn(page, ADMIN)
  await page.goto(`/chat?c=${conversation.id}`)
  await expect(dockThread(page).getByText(conversation.text)).toBeVisible({ timeout: 20_000 })
  return { conversation, ids, thread: dockThread(page) }
}

test.describe('artefacts @SC-2243', () => {
  test('its card in the conversation opens its own view, with Chat pinned to the conversation', async ({ page }) => {
    const title = unique('E2E checkout page')
    const { conversation, thread } = await conversationWith(page, [PAGE(title)])
    const card = thread.getByTestId('artefact-card')
    await expect(card).toHaveAccessibleName(new RegExp(`^${title}, Page · 2 files · updated `))
    await card.click()

    await expect(layer(page)).toBeVisible()
    await expect(bar(page).getByRole('heading', { name: title })).toBeVisible()
    await expect(bar(page).getByTestId('artefact-badge')).toHaveText('Artefact · Page')
    const chat = page.getByTestId('pinned-chat')
    await expect(chat).toBeVisible()
    await expect(chat).toHaveAccessibleName(/^Chat, pinned to /)
    await expect(chat.getByText(conversation.text)).toBeVisible()
    await expect(chatButton(page)).toHaveAttribute('aria-pressed', 'true')

    await chat.getByRole('button', { name: 'Close the chat' }).click()
    await expect(chat).toHaveCount(0)
    await expect(chatButton(page)).toHaveAttribute('aria-pressed', 'false')
    await bar(page).getByRole('button', { name: 'Close', exact: true }).click()
    await expect(layer(page)).toHaveCount(0)
    await expect(card).toBeVisible()
  })

  test('by its own address, a page is drawn inside the platform’s wrapper, runs its own scripts, and asks before a link leaves', async ({ page }) => {
    const title = unique('E2E drawn page')
    const { ids } = await conversationWith(page, [PAGE(title)])
    await page.goto(artefactAddress(ids[0]!))
    await expect(layer(page)).toBeVisible()
    // Opened from a link, not from the conversation: the chat panel starts closed.
    await expect(chatButton(page)).toHaveAttribute('aria-pressed', 'false')

    const outer = page.getByTestId('artefact-body').locator('iframe[title="index.html"]')
    await expect(outer).toHaveAttribute('sandbox', ARTEFACT_WRAPPER_FRAME_SANDBOX, { timeout: 20_000 })
    expect(await outer.getAttribute('src')).toMatch(/\/t\/[^/#]+#entry=index\.html$/)
    const wrapper = page.frameLocator('[data-testid="artefact-body"] iframe[title="index.html"]')
    await expect(wrapper.locator('iframe#page')).toHaveAttribute('sandbox', 'allow-scripts')
    const drawn = wrapper.frameLocator('iframe#page')
    await expect(drawn.getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 })
    await expect(drawn.locator('#inline')).toHaveText('The inline script ran')
    await expect(drawn.locator('#own-file')).toHaveText('Its own app.js ran')

    await drawn.getByRole('link', { name: 'Somewhere else' }).click()
    const leaving = page.getByRole('dialog', { name: 'Leaving Agenthix' })
    await expect(leaving).toContainText('https://example.com/leaving?from=e2e')
    await leaving.getByRole('button', { name: 'Cancel' }).click()
    await expect(leaving).toHaveCount(0)
  })

  test('the dock keeps hearing its conversation after the artefact’s view and its chat close', async ({ page }) => {
    test.setTimeout(120_000)
    const left: string[] = []
    const heard: string[] = []
    let opened = false
    let closed = false
    page.on('websocket', ws => {
      // Counted from the view's opening: before it, React's development mode mounts each screen twice, and the
      // dock's thread lets go of its room and takes it again as it does.
      ws.on('framesent', ({ payload }) => { if (opened && typeof payload === 'string' && payload.includes('unsubscribeFromConversation')) left.push(payload) })
      ws.on('framereceived', ({ payload }) => {
        if (closed && typeof payload === 'string' && /"conversation:(delta|message)"/.test(payload)) heard.push(payload)
      })
    })
    const thread = await startConversation(page)
    const conversationId = conversationIdOf(page)
    await seedArtefact(conversationId, PAGE(unique('E2E live page')))
    await page.reload()
    await expect(thread.getByTestId('artefact-card')).toBeVisible({ timeout: 20_000 })
    opened = true
    await thread.getByTestId('artefact-card').click()
    await expect(page.getByTestId('pinned-chat')).toBeVisible()
    await bar(page).getByRole('button', { name: 'Close', exact: true }).click()
    await expect(layer(page)).toHaveCount(0)
    closed = true
    // The view and its pinned chat let go of the room; the dock still holds it, so nothing leaves it.
    expect(left.filter(f => f.includes(conversationId))).toEqual([])

    const input = thread.getByRole('textbox').last()
    await input.fill('Once more.')
    await thread.getByRole('button', { name: 'Send' }).click()
    await expect(thread.getByText(REPLY)).toHaveCount(2, { timeout: 30_000 })
    expect(heard.length).toBeGreaterThan(0)
  })

  test("the conversation's list: Delete puts one in Recently deleted, and Restore brings it back", async ({ page }) => {
    const kept = unique('E2E kept page')
    const gone = unique('E2E deleted notes')
    const { thread } = await conversationWith(page, [PAGE(kept), NOTES(gone)])
    await expect(thread.getByTestId('artefact-card')).toHaveCount(2)
    await thread.getByRole('button', { name: 'Conversation menu' }).click()
    await page.getByRole('menuitem', { name: 'Artefacts · 2' }).click()
    const list = page.getByRole('dialog', { name: 'Artefacts in this conversation' })
    await expect(list.getByRole('button', { name: `Open ${kept}` })).toBeVisible()

    await list.getByRole('button', { name: `More for ${gone}` }).click()
    await page.getByRole('menu', { name: gone }).getByRole('menuitem', { name: /^Delete/ }).click()
    await expect(list.getByRole('button', { name: `Open ${gone}` })).toHaveCount(0)
    await expect(thread.getByTestId('artefact-card')).toHaveCount(1)
    await list.getByRole('button', { name: 'Recently deleted · 1' }).click()
    const deleted = list.getByRole('list', { name: 'Recently deleted' })
    await expect(deleted).toContainText(gone)
    await expect(deleted).toContainText('Deleted today · gone in 30 days')

    await deleted.getByRole('button', { name: 'Restore' }).click()
    await expect(list.getByRole('button', { name: `Open ${gone}` })).toBeVisible()
    await expect(list.getByRole('button', { name: /^Recently deleted/ })).toHaveCount(0)
    await expect(thread.getByTestId('artefact-card')).toHaveCount(2)
  })

  test('a deleted artefact’s view says so, with Restore', async ({ page }) => {
    const title = unique('E2E deleted from its view')
    const { ids } = await conversationWith(page, [NOTES(title)])
    await page.goto(artefactAddress(ids[0]!))
    await bar(page).getByRole('button', { name: 'More' }).click()
    await page.getByRole('menu', { name: title }).getByRole('menuitem', { name: /^Delete/ }).click()
    const notShown = page.getByTestId('artefact-not-shown')
    await expect(notShown).toContainText('Deleted. It stays in Recently deleted for 30 days')
    await notShown.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByTestId('artefact-body')).toBeVisible({ timeout: 20_000 })
  })

  test('Your artefacts lists it with its place, and opens its view with the chat closed', async ({ page }) => {
    const title = unique('E2E listed notes')
    await conversationWith(page, [NOTES(title)])
    await page.getByRole('link', { name: 'Your artefacts' }).first().click()
    await expect(page).toHaveURL(/\/artefacts/)
    const row = page.getByTestId('artefacts-list').getByRole('button', { name: `Open ${title}` })
    await expect(row).toContainText('Document · Your space · Conversation “E2E artefacts')
    await row.click()
    await expect(bar(page).getByRole('heading', { name: title })).toBeVisible()
    await expect(chatButton(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('Copy to… copies its files into a new folder named after it in Your space, says where, and opens the copy', async ({ page }) => {
    test.setTimeout(90_000)
    const title = unique('E2E copied notes')
    const { ids } = await conversationWith(page, [NOTES(title)])
    await page.goto(artefactAddress(ids[0]!))
    await bar(page).getByRole('button', { name: 'Copy to…' }).click()
    const dialog = page.getByRole('dialog', { name: `Copy “${title}” to…` })
    await expect(dialog).toContainText('1 file: notes.md')
    await expect(dialog.getByRole('button', { name: 'Copy', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Folder' }).click()
    await dialog.getByTestId('folder-choice').getByRole('button', { name: 'Use this folder' }).click({ timeout: 20_000 })
    await dialog.getByRole('button', { name: 'Copy', exact: true }).click()

    const done = page.getByRole('dialog', { name: `“${title}” copied` })
    await expect(done.getByRole('status')).toHaveText(`Copied to Your space › Files › ${title}.`, { timeout: 30_000 })
    await done.getByRole('button', { name: 'Open in Your space' }).click()
    // A file opens in the same full-screen view as an artefact.
    await expect(page.getByTestId('file-view').getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 })
  })

  test.describe('failures made on purpose', () => {
    test.describe('from two places', () => {
      skipUnlessSeeded(test, { E2E_KNOWLEDGE_PROJECT_KEY: KNOWLEDGE_PROJECT_KEY }, 'needs a project the administrator is in: run seed-e2e-knowledge.mjs and set E2E_KNOWLEDGE_PROJECT_KEY')

      test('one from two places can’t be copied, and says why before any folder is chosen', async ({ page }) => {
        const title = unique('E2E two places')
        const conversation = await seedConversation(unique('E2E artefacts'))
        // Two source places: R3 copies it nowhere until it is shared. The second is a project the administrator is in:
        // a record naming a place its reader can't access is not shown to them at all.
        const project = await projectByKey(KNOWLEDGE_PROJECT_KEY!)
        const id = await seedArtefact(conversation.id, NOTES(title, {
          sourcePlaces: [`person:${conversation.userId}`, `project:${project.id}`],
        }))
        await signIn(page, ADMIN)
        await page.goto(artefactAddress(id))
        await bar(page).getByRole('button', { name: 'Copy to…' }).click()
        const refused = page.getByRole('dialog', { name: `“${title}” can't be copied` })
        await expect(refused.getByTestId('attention-text')).toHaveText(`This came from Your space and ${project.name}; it can't be copied until it is shared.`)
        await expect(page.getByRole('dialog', { name: /^Copy “/ })).toHaveCount(0)
      })
    })

    test('a record whose files are missing says so in its view', async ({ page }) => {
      const title = unique('E2E missing files')
      const { ids } = await conversationWith(page, [NOTES(title, { entry: 'gone.md' })])
      await page.goto(artefactAddress(ids[0]!))
      await expect(page.getByTestId('artefact-not-shown')).toContainText("This artefact's files are missing.")
    })

    test("hq's relay not answering is said in the view, and Try again opens it", async ({ page }) => {
      const title = unique('E2E relay down')
      const { ids } = await conversationWith(page, [NOTES(title)])
      await answerOperation(page, 'open-artefact', { json: { state: 'no-relay' } })
      await page.goto(artefactAddress(ids[0]!))
      await expect(layer(page)).toContainText("HQ's relay isn't answering, so its files can't be reached right now.")
      await page.unroute('**/operations/open-artefact')
      await layer(page).getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByTestId('artefact-body')).toBeVisible({ timeout: 20_000 })
    })

    test('a Delete that fails says why in a dialog, with Try again', async ({ page }) => {
      const title = unique('E2E not deleted')
      const { ids } = await conversationWith(page, [NOTES(title)])
      await answerOperation(page, 'delete-artefact', { status: 500, message: 'HQ is restarting.' })
      await page.goto(artefactAddress(ids[0]!))
      await bar(page).getByRole('button', { name: 'More' }).click()
      await page.getByRole('menu', { name: title }).getByRole('menuitem', { name: /^Delete/ }).click()
      const failed = page.getByRole('dialog', { name: `“${title}” was not deleted` })
      await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible()
      await expect(page.getByTestId('artefact-body')).toBeVisible()
    })
  })
})
