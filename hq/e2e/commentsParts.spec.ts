import { test, expect, type Locator } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { artefactAddress, closeRecords, pageFiles, seedArtefact, seedConversation } from './fixtures/conversationRecords'
import { writePlaceFile } from './fixtures/placeFiles'
import { PRICING, addComment, commentsButton, layer, openComments, openPlaceFile, panel, pins, rows } from './fixtures/comments'

/**
 * Comments on each kind of part (the unit's comments spec, *the part and re-finding it*; plan tasks 6.2, 6.3 and 6.7):
 * a table's cell, row and column, whose pins stay with their rows when the table is sorted; a page artefact, where
 * the part is proposed from inside the page and marked so on the Add form, and a link in the page is not followed
 * while picking; and a place's file an agent changed while it was open, said in the panel until the new version is
 * shown.
 */
test.describe.configure({ mode: 'default' })
test.afterAll(closeRecords)

const TABLE = 'region,quarter,revenue\nNorth,Q3,1200\nSouth,Q3,950\nEast,Q3,1430\n'

/** The vertical distance between a pin and what it points at. */
async function apart(pin: Locator, part: Locator): Promise<number> {
  const [a, b] = [await pin.boundingBox(), await part.boundingBox()]
  if (!a || !b) throw new Error('a pin or its part is not drawn')
  return Math.abs(a.y - b.y)
}

test.describe('comments on parts @SC-2254', () => {
  test('a table: a cell, a row number and a column header; sorted, the pins stay with their rows', async ({ page }) => {
    test.setTimeout(120_000)
    await openPlaceFile(page, 'revenue', 'csv', TABLE)
    await expect(page.getByRole('table')).toBeVisible({ timeout: 20_000 })
    const p = await openComments(page)
    const north = layer(page).locator('[data-cell="1,2"]')
    await addComment(page, async () => {
      await north.click()
      await expect(p.getByTestId('picked-quote')).toContainText('1200')
    }, 'North’s revenue looks low.')
    await addComment(page, () => layer(page).locator('[data-row-head="2"]').click(), 'Check the South row.')
    await addComment(page, () => layer(page).locator('[data-column-head="1"]').click(), 'Quarter is always Q3.')
    await expect(rows(page)).toHaveCount(3)
    await expect(pins(page)).toHaveCount(3)

    const pin1 = pins(page).filter({ hasText: /^1$/ })
    const pin2 = pins(page).filter({ hasText: /^2$/ })
    const southHead = layer(page).locator('[data-row-head="2"]')
    expect(await apart(pin1, north)).toBeLessThan(8)
    expect(await apart(pin2, southHead)).toBeLessThan(8)

    // While picking, a header's sort did not act; now it does, and each pin moves with its row.
    const before = (await north.boundingBox())!.y
    await page.getByRole('columnheader', { name: /revenue/ }).getByRole('button').click()
    await expect(page.getByRole('columnheader', { name: /revenue/ })).toHaveAttribute('aria-sort', 'ascending')
    await expect.poll(async () => (await north.boundingBox())!.y).not.toBe(before)
    await expect.poll(() => apart(pin1, north)).toBeLessThan(8)
    await expect.poll(() => apart(pin2, southHead)).toBeLessThan(8)
    await expect(pins(page)).toHaveCount(3)
  })

  test('a page artefact: a heading outlined while picking, picked inside the page and marked on the Add form; a link is not followed while picking', async ({ page }) => {
    test.setTimeout(120_000)
    const title = `E2E commented page ${Date.now().toString(36)}`
    const conversation = await seedConversation(`E2E comments ${Date.now().toString(36)}`)
    const id = await seedArtefact(conversation.id, { title, kind: 'page', entry: 'index.html', files: pageFiles(title) })
    await signIn(page, ADMIN)
    await page.goto(artefactAddress(id))
    const drawn = page.frameLocator('[data-testid="artefact-body"] iframe[title="index.html"]').frameLocator('iframe#page')
    await expect(drawn.getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 })
    const p = await openComments(page)
    await expect(p.getByTestId('comments-seen-by')).toHaveText(/^Seen by the members of /)

    await addComment(page, async () => {
      // Before the press, what the pointer is on is outlined by hq, over the frame.
      await drawn.getByRole('heading', { name: title }).hover()
      await expect(page.getByTestId('comment-pointing')).toBeVisible()
      await drawn.getByRole('heading', { name: title }).click()
      await expect(p.getByTestId('picked-in-page')).toContainText('Picked on the page: ')
      await expect(p.getByTestId('picked-quote')).toContainText(title)
      await expect(page.getByTestId('comment-picked')).toBeVisible()
    }, 'Make the heading shorter.')
    await expect(rows(page).first()).toContainText('Make the heading shorter.')
    await expect(commentsButton(page)).toHaveText('Comments · 1')

    // Picking: a press on the link is a pick, never the link.
    await p.getByRole('button', { name: 'Add a comment' }).click()
    const form = p.getByTestId('add-comment-form')
    await drawn.getByRole('link', { name: 'Somewhere else' }).click()
    await expect(form.getByTestId('picked-in-page')).toBeVisible()
    await page.waitForTimeout(1_000)
    await expect(page.getByRole('dialog', { name: 'Leaving Agenthix' })).toHaveCount(0)
    // After Cancel the page is the page's again: the link asks before it leaves.
    await form.getByRole('button', { name: 'Cancel' }).click()
    await expect(form).toHaveCount(0)
    await drawn.getByRole('link', { name: 'Somewhere else' }).click()
    const leaving = page.getByRole('dialog', { name: 'Leaving Agenthix' })
    await expect(leaving).toContainText('https://example.com/leaving?from=e2e')
    await leaving.getByRole('button', { name: 'Cancel' }).click()
  })

  test('a place’s file changed while open: said in the panel, with no pins, until Show the new version', async ({ page }) => {
    test.setTimeout(120_000)
    const file = await openPlaceFile(page, 'changing', 'md', PRICING())
    await openComments(page)
    await addComment(page, () => layer(page).getByText('The team plan costs forty a month.').click(), 'Forty is too much.')
    await expect(pins(page)).toHaveCount(1)

    // An agent writes the file again: a new opening paragraph, the commented one kept.
    await writePlaceFile(file.path.split('/').pop()!, PRICING('Prices from January.'))
    await commentsButton(page).click()
    await expect(panel(page)).toHaveCount(0)
    await openComments(page)
    await expect(panel(page)).toContainText('This file changed since it was opened.', { timeout: 20_000 })
    await expect(pins(page)).toHaveCount(0)
    await expect(panel(page).getByRole('button', { name: 'Add a comment' })).toHaveCount(0)

    await panel(page).getByRole('button', { name: 'Show the new version' }).click()
    await expect(layer(page).getByText('Prices from January.')).toBeVisible({ timeout: 20_000 })
    await expect(panel(page)).not.toContainText('This file changed since it was opened.', { timeout: 20_000 })
    await expect(pins(page)).toHaveCount(1)
    const pin = pins(page)
    const team = layer(page).getByText('The team plan costs forty a month.')
    expect(await apart(pin, team)).toBeLessThan(12)
    await expect(panel(page).getByRole('button', { name: 'Add a comment' })).toBeVisible()
  })
})
