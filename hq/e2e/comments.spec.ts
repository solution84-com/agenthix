import { test, expect } from '@playwright/test'
import { REPLY } from './fixtures/standInModel'
import { conversationIdOf, startConversation } from './fixtures/conversationFiles'
import { closeRecords } from './fixtures/conversationRecords'
import {
  PRICING, addComment, commentsButton, layer, openComments, openPlaceFile, panel, pins, rowOpener, rows,
} from './fixtures/comments'

/**
 * Comments on a place's file (the unit's comments spec, sections 5 and 6, *Screens*): Comments mode of the full-screen
 * view on a Markdown file in the administrator's own space, ＋ Add on a block, its pin and its card with a reply,
 * Resolve, Open and Resolved, comments at one spot stacked as one pin; Mention with its chips and a reply from the
 * thread going to that conversation. The file is written into the site's storage as an agent leaves one
 * (`fixtures/placeFiles.ts`).
 */
test.describe.configure({ mode: 'default' })
test.afterAll(closeRecords)

test.describe('comments @SC-2254', () => {
  test('a Markdown file: ＋ Add on a block, its pin, a thread and a reply, a stack of two, Resolve', async ({ page }) => {
    test.setTimeout(120_000)
    await openPlaceFile(page, 'pricing', 'md', PRICING())
    const p = await openComments(page)
    await expect(p.getByTestId('comments-seen-by')).toHaveText(/Your space/)
    await expect(p.getByTestId('comments-empty')).toBeVisible()

    const starter = layer(page).getByText('The starter plan costs ten a month.')
    await addComment(page, async () => {
      await expect(layer(page)).toHaveAttribute('data-picking', 'true')
      await starter.click()
      await expect(page.getByTestId('comment-picked')).toBeVisible()
      await expect(p.getByTestId('picked-quote')).toHaveText('The starter plan costs ten a month.')
    }, 'Say twelve, not ten.')
    await expect(commentsButton(page)).toHaveText('Comments · 1')
    await expect(layer(page)).not.toHaveAttribute('data-picking', 'true')
    const pin = pins(page)
    await expect(pin).toHaveCount(1)
    await expect(pin).toHaveAccessibleName('Comment 1, Say twelve, not ten.')

    // A pin pressed opens its compact card on the file, its row selected; ✕ closes it and lets go of the comment.
    await pin.click()
    const card = page.getByTestId('comment-card')
    await expect(card).toContainText('Say twelve, not ten.')
    await expect(page.getByTestId('comment-outline')).toBeVisible()
    await expect(card.getByTestId('reply-box')).toHaveCount(0)
    await card.getByRole('button', { name: 'Close the card' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByTestId('comment-outline')).toHaveCount(0)

    // Open thread on the card opens the whole thread in the panel; the reply stays on the comment, never sent.
    await pin.click()
    await card.getByTestId('open-thread').click()
    await expect(card).toHaveCount(0)
    const box = p.getByTestId('comment-thread').getByTestId('reply-box')
    await expect(box).toContainText('stays on the comment')
    await box.getByRole('textbox', { name: 'Reply' }).fill('Twelve is what the page says elsewhere.')
    await box.getByRole('button', { name: 'Reply', exact: true }).click()
    await expect(p.getByTestId('comment-thread')).toContainText('Twelve is what the page says elsewhere.', { timeout: 20_000 })
    await p.getByTestId('comment-thread').getByRole('button', { name: 'All comments' }).click()
    await expect(rows(page).first().getByTestId('latest-reply')).toContainText('Twelve is what the page says elsewhere.')
    // Escape lets go of the chosen comment: no outline is left.
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('comment-outline')).toHaveCount(0)

    // A second comment on the same block: one pin with a count.
    await addComment(page, () => starter.click(), 'And put it in bold.')
    await expect(pins(page)).toHaveCount(1)
    await expect(pins(page)).toHaveAccessibleName(/^Comments 1 and 1 more here, /)
    await expect(p.getByRole('tab', { name: 'Open · 2' })).toBeVisible()

    // Resolve the second, from its thread: it leaves the pin and Open, and reads under Resolved, final.
    await rows(page).filter({ hasText: 'And put it in bold.' }).getByRole('button', { name: /: open its thread$/ }).click()
    await p.getByTestId('comment-thread').getByRole('button', { name: 'Resolve' }).click()
    await expect(p.getByTestId('comment-thread')).toContainText('Resolved is final.', { timeout: 20_000 })
    await p.getByTestId('comment-thread').getByRole('button', { name: 'All comments' }).click()
    await expect(p.getByRole('tab', { name: 'Open · 1' })).toBeVisible({ timeout: 20_000 })
    await expect(pins(page)).toHaveAccessibleName('Comment 1, Say twelve, not ten.')
    await p.getByRole('tab', { name: 'Resolved · 1' }).click()
    const resolved = rows(page)
    await expect(resolved).toHaveCount(1)
    await expect(resolved).toContainText('And put it in bold.')
    await expect(resolved).toContainText(/Resolved by You · .* · cleared in 30 days/)
    await expect(resolved.getByRole('button', { name: 'Resolve' })).toHaveCount(0)
    await rowOpener(page, 2).click()
    await expect(p.getByTestId('comment-thread')).toContainText('Resolved is final.')
    await expect(p.getByTestId('reply-box')).toHaveCount(0)

    // Escape closes the thread, then the panel.
    await page.keyboard.press('Escape')
    await expect(p.getByTestId('comment-thread')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(page.getByTestId('file-view')).toBeVisible()
  })

  test('Mention: a chip in the box, the sent message’s chip, and a reply from the thread going to that conversation', async ({ page }) => {
    test.setTimeout(150_000)
    await startConversation(page)
    const conversationId = conversationIdOf(page)
    await openPlaceFile(page, 'sent', 'md', PRICING(), conversationId)
    await openComments(page)
    await addComment(page, () => layer(page).getByText('The team plan costs forty a month.').click(), 'Forty is too much.')
    // Mention keeps Comments open (several can go in one message) and the tile says Mentioned; Chat shows the chip.
    await rows(page).first().getByRole('button', { name: 'Mention' }).click()
    await expect(rows(page).first().getByTestId('comment-mentioned')).toBeVisible()
    await page.getByTestId('file-bar').getByRole('button', { name: /^Chat/ }).click()

    const chat = page.getByTestId('pinned-chat')
    await expect(chat).toBeVisible()
    await expect(panel(page)).toHaveCount(0)
    const tray = chat.getByTestId('tray-comments')
    // A chip names its part by its first 32 characters.
    await expect(tray).toHaveText('1 · The team plan costs forty a mon…')
    await chat.getByRole('textbox').last().fill('Please look at this comment.')
    await chat.getByRole('button', { name: 'Send' }).click()
    await expect(chat.getByTestId('tray-comments')).toHaveCount(0, { timeout: 20_000 })
    const chip = chat.getByTestId('comment-chip')
    await expect(chip).toHaveCount(1, { timeout: 20_000 })
    await expect(chip).toHaveText('The team plan costs forty a mon…')
    await expect(chat.getByText(REPLY)).toHaveCount(2, { timeout: 30_000 })

    // The chip opens Comments mode at its comment; the thread says where it was sent.
    await chip.click()
    const thread = panel(page).getByTestId('comment-thread')
    await expect(thread).toContainText('Forty is too much.')
    const box = thread.getByTestId('reply-box')
    await expect(box).toContainText(/goes to /)
    await expect(box).not.toContainText('stays on the comment')
    await box.getByRole('textbox', { name: 'Reply' }).fill('Thirty would do.')
    await box.getByRole('button', { name: 'Reply', exact: true }).click()
    await expect(thread).toContainText('Thirty would do.', { timeout: 20_000 })
    await expect(thread).toContainText(/sent to /)
    await thread.getByRole('button', { name: 'All comments' }).click()
    await expect(rows(page).first()).toContainText('Thirty would do.')

    // The reply went to the conversation, as a message carrying the comment.
    await page.getByTestId('file-bar').getByRole('button', { name: /^Chat/ }).click()
    await expect(chat.getByText('Thirty would do.')).toBeVisible({ timeout: 20_000 })
    await expect(chat.getByTestId('comment-chip')).toHaveCount(2, { timeout: 20_000 })
    await expect(chat.getByTestId('comment-chip').last()).toHaveText('Reply on The team plan costs forty a mon…')
    await expect(chat.getByText(REPLY)).toHaveCount(3, { timeout: 30_000 })
  })
})
