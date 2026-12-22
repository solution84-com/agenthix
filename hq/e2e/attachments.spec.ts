import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { skipUnlessSeeded } from './fixtures/seeded'
import {
  PNG, answerOperation, pickFiles, runName, sendPhotoAndFile, startConversation, type SentFiles,
} from './fixtures/conversationFiles'

/**
 * A conversation's photos and files (attachments spec, *Screens*; adr-0203) and a task's files (section 10): a photo
 * and a file are added with ＋, sent, shown in the message and opened in its full-screen view; a file too large or of a kind
 * not taken is refused, saying why; a thumbnail hq's relay can't serve says so, with Try again; a task's Files tab takes
 * an upload; the ⋯ on a message's file, the Photos and files list from the conversation's ⋯, and Copy to… with its
 * folder picker.
 *
 * The conversations talk on the stand-in model (fixtures/standInModel.ts). The thumbnails and the viewer read through
 * hq's relay (scripts/dev/relay.sh). Copy to…'s folder picker and its copy reach the site holding the administrator's
 * own space; the failures made on purpose answer those operations here instead. A file opened from a message opens in
 * its full-screen view (`FileViewerHost.tsx`).
 */
test.describe.configure({ mode: 'default' })

const PROJECT_KEY = process.env.E2E_TASK_FILES_PROJECT_KEY
const conversationMenu = (thread: SentFiles['thread']) => thread.getByRole('button', { name: 'Conversation menu' })

test.describe("a conversation's photos and files", () => {
  const fileView = (page: Page) => page.getByTestId('file-view')
  test('a photo and a file are added, sent, shown in the message and opened', async ({ page }) => {
    test.setTimeout(120_000)
    const { thread, photo, file, note } = await sendPhotoAndFile(page)
    const sent = thread.getByTestId('shared-in-message').last()
    await expect(sent.getByRole('img', { name: photo })).toBeVisible({ timeout: 20_000 })
    await expect(sent.getByText(/^Text · \d+ B$/)).toBeVisible()

    await sent.getByRole('button', { name: `Open ${file}` }).click()
    const viewer = fileView(page)
    await expect(viewer).toBeVisible()
    await expect(viewer.getByText(note)).toBeVisible({ timeout: 20_000 })
    await page.goBack()
    await expect(viewer).toHaveCount(0)

    await sent.getByRole('button', { name: `Open ${photo}` }).click()
    // The view's own picture, not the message's thumbnail in its Chat panel.
    await expect(fileView(page).locator(`xpath=.//img[@alt="${photo}"][not(ancestor::*[@data-testid="pinned-chat"])]`)).toBeVisible({ timeout: 20_000 })
    await page.goBack()

    await conversationMenu(thread).click()
    await expect(page.getByRole('menuitem', { name: /^Rename|^Delete/ }).first()).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /^Artefacts, / })).toHaveCount(1)
  })

  test('a file too large and one of a kind not taken are refused when added, each saying why', async ({ page }) => {
    test.setTimeout(90_000)
    const thread = await startConversation(page)
    const big = runName('e2e-big', 'pdf')
    const clip = runName('e2e-clip', 'mov')
    await pickFiles(page, thread, [
      { name: big, mimeType: 'application/pdf', buffer: Buffer.alloc(11 * 1024 * 1024, 1) },
      { name: clip, mimeType: 'video/quicktime', buffer: Buffer.from('not a photo') },
    ])
    const refused = thread.getByTestId('shared-refused')
    await expect(refused).toContainText(`${big} is 11 MB; files can be up to 10 MB.`)
    await expect(refused).toContainText(`${clip} can't be added: it isn't a photo, a PDF or a text file.`)
    await expect(refused.getByRole('button', { name: 'Allowed kinds' })).toBeVisible()
    await expect(thread.getByTestId('shared-tray')).toHaveCount(0)
  })

  test("a photo hq's relay can't serve says so in the message, and Try again shows it", async ({ page }) => {
    test.setTimeout(90_000)
    const thread = await startConversation(page)
    await answerOperation(page, 'open-conversation-attachment', { json: { state: 'relay-unavailable', siteName: 'HQ', relayName: "HQ's relay" } })
    const photo = runName('e2e-unreached', 'png')
    await pickFiles(page, thread, [{ name: photo, mimeType: 'image/png', buffer: PNG }])
    await thread.getByRole('button', { name: 'Send' }).click()
    const unreached = thread.getByTestId('shared-in-message').last().getByTestId('attachment-unreachable')
    await expect(unreached).toContainText(photo, { timeout: 20_000 })
    await expect(unreached).toContainText("Can't be reached right now")
    await page.unroute('**/operations/open-conversation-attachment')
    await unreached.getByRole('button', { name: 'Try again' }).click()
    await expect(thread.getByTestId('shared-in-message').last().getByRole('img', { name: photo })).toBeVisible({ timeout: 20_000 })
  })

  test.describe("a task's Files tab", () => {
    skipUnlessSeeded(test, { E2E_TASK_FILES_PROJECT_KEY: PROJECT_KEY }, 'needs a project the administrator may work in, with a task: run seed-e2e-knowledge.mjs and set E2E_TASK_FILES_PROJECT_KEY')

    test("takes a file with Upload, into the task's folder", async ({ page }) => {
      test.setTimeout(60_000)
      await signIn(page, ADMIN)
      await page.goto(`/tasks/${PROJECT_KEY}-1?tab=files`)
      test.skip(await page.getByRole('heading', { name: /^There is no task / }).isVisible().catch(() => false), 'needs task 1 in the project')
      const drop = page.getByTestId('upload-drop')
      await expect(drop.getByRole('button', { name: 'Upload' })).toBeVisible({ timeout: 20_000 })
      const name = runName('e2e-upload', 'txt')
      await drop.locator('input[type="file"][aria-label="Files to upload"]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('Uploaded by the end-to-end run.') })
      const row = drop.getByRole('list', { name: 'Uploads' }).getByRole('listitem').filter({ hasText: name })
      await expect(row).toHaveAttribute('data-state', 'done', { timeout: 20_000 })
      await expect(drop.getByRole('button', { name, exact: true })).toBeVisible({ timeout: 20_000 })
    })
  })

  test("a message's file has ⋯, and the conversation's ⋯ opens Photos and files", async ({ page }) => {
    test.setTimeout(120_000)
    const { thread, photo, file } = await sendPhotoAndFile(page)
    const sent = thread.getByTestId('shared-in-message').last()
    await sent.getByRole('button', { name: `More for ${file}` }).click()
    const menu = page.getByRole('menu', { name: file })
    await expect(menu.getByRole('menuitem', { name: 'Open' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /^Copy to/ })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Download' })).toBeVisible()
    await expect(menu).toContainText('Deleted with the conversation')
    await page.keyboard.press('Escape')

    await conversationMenu(thread).click()
    await page.getByRole('menuitem', { name: 'Photos and files, 2' }).click()
    const list = page.getByRole('dialog', { name: 'Photos and files in this conversation' })
    await expect(list.getByRole('button', { name: `Open ${photo}` })).toBeVisible()
    await expect(list.getByRole('button', { name: `Open ${file}` })).toBeVisible()
    await expect(list.getByText(/^Text · \d+ B · added by you · /)).toBeVisible()
    await list.getByRole('button', { name: `Open ${file}` }).click()
    await expect(list).toHaveCount(0)
    await expect(fileView(page)).toBeVisible()
  })

  test('Copy to… picks a folder, copies the file, says where, and opens it in the place', async ({ page }) => {
    test.setTimeout(120_000)
    const { thread, file, note } = await sendPhotoAndFile(page)
    await thread.getByTestId('shared-in-message').last().getByRole('button', { name: `More for ${file}` }).click()
    await page.getByRole('menu', { name: file }).getByRole('menuitem', { name: /^Copy to/ }).click()
    const dialog = page.getByRole('dialog', { name: `Copy “${file}” to…` })
    await expect(dialog.getByRole('button', { name: 'Copy', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Folder' }).click()
    await dialog.getByTestId('folder-choice').getByRole('button', { name: 'Use this folder' }).click({ timeout: 20_000 })
    await dialog.getByRole('button', { name: 'Copy', exact: true }).click()

    const done = page.getByRole('dialog', { name: `“${file}” copied` })
    await expect(done.getByRole('status')).toHaveText(/^Copied to .+ › Files( as .+: the name was taken)?\.$/, { timeout: 30_000 })
    await done.getByRole('button', { name: /^Open in / }).click()
    await expect(fileView(page).getByText(note)).toBeVisible({ timeout: 20_000 })
  })

  test('a Copy to… refused says why in a dialog with Try again, and Close goes back to the choice', async ({ page }) => {
    test.setTimeout(120_000)
    const { thread, file } = await sendPhotoAndFile(page)
    // Answered here, so no site is needed: an empty folder to pick, and the server's refusal.
    await answerOperation(page, 'list-location-files', { json: { entries: [] } })
    const why = 'This came from Payments; copy it there, or share it first.'
    await answerOperation(page, 'copy-attachment-to', { status: 403, message: why })
    await thread.getByTestId('shared-in-message').last().getByRole('button', { name: `More for ${file}` }).click()
    await page.getByRole('menu', { name: file }).getByRole('menuitem', { name: /^Copy to/ }).click()
    const dialog = page.getByRole('dialog', { name: `Copy “${file}” to…` })
    await dialog.getByRole('button', { name: 'Folder' }).click()
    await expect(dialog.getByText('No folders in here.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Use this folder' }).click()
    await dialog.getByRole('button', { name: 'Copy', exact: true }).click()

    const refused = page.getByRole('dialog', { name: new RegExp(`^“${file.replace(/\./g, '\\.')}” was not copied to `) })
    await expect(refused.getByTestId('attention-text')).toHaveText(why)
    await expect(refused.getByRole('button', { name: 'Try again' })).toBeVisible()
    await refused.getByRole('button', { name: 'Close' }).first().click()
    await expect(page.getByRole('dialog', { name: `Copy “${file}” to…` })).toBeVisible()
  })

  test('a Download that fails says so in the thread, with Try again', async ({ page }) => {
    test.setTimeout(120_000)
    const { thread, file } = await sendPhotoAndFile(page)
    await answerOperation(page, 'get-attachment-link', { status: 500, message: 'The relay is restarting.' })
    await thread.getByTestId('shared-in-message').last().getByRole('button', { name: `More for ${file}` }).click()
    await page.getByRole('menu', { name: file }).getByRole('menuitem', { name: 'Download' }).click()
    const line = thread.getByText(`${file} was not downloaded`)
    await expect(line).toBeVisible()
    await expect(thread.getByRole('button', { name: 'Try again' }).last()).toBeVisible()
  })
})
