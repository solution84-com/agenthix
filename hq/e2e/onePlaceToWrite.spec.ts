import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER } from './fixtures/auth'
import { at } from './fixtures/address'

// One place to write (the chat panel board's f5): Home shows the state of HQ with no box of its own, a floating box
// at its foot only while the chat panel is hidden; the Chat page is the list for working through conversations, its
// search and filters in its address; a task's page has Talk about this task in place of a box. Pure UI behaviour
// only the browser proves. Needs the seeded e2e accounts (e2e/README.md); the task test also needs E2E_TASK_KEY.

test.use({ viewport: { width: 1280, height: 800 } })

/** The right rail's Chat: shows Chat, or hides the panel while Chat is the view shown. */
const chat = (page: Page) => page.getByRole('navigation', { name: 'You and your conversations' }).getByRole('button', { name: /^Chat/ }).click()

test.beforeEach(async ({ page }) => {
  await signIn(page, MEMBER)
})

test.describe('Home and the Chat page keep one box @SC-509', () => {
  test('Home shows how HQ is doing and floats a box at its foot only while the chat is minimised', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Needs you' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Running now' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Pinned projects' })).toBeVisible()
    await expect(page.getByTestId('dock')).toBeVisible()
    // Kernel's first suggestions arrive with the agents and push the regions down; measure once they are drawn.
    await expect(page.getByTestId('first-suggestions')).toBeVisible()
    // The panel opens only when asked (polish round 1, F3): on a first visit it is hidden, and the box floats.
    await expect(page.getByTestId('dock')).toHaveAttribute('data-position', 'collapsed')
    await expect(page.getByTestId('floating-composer')).toBeVisible()
    await expect(page.getByTestId('floating-composer').getByRole('textbox', { name: 'Ask any agent…' })).toBeVisible()

    const before = await page.getByRole('region', { name: 'Needs you' }).boundingBox()
    await chat(page)
    await expect(page.getByTestId('floating-composer')).toHaveCount(0)
    // The page's content does not move when the box goes.
    const after = await page.getByRole('region', { name: 'Needs you' }).boundingBox()
    expect(after!.y).toBe(before!.y)
  })

  test('/chat opens the one list, maximised over Home; ⤡ gives Home back with its floating box', async ({ page }) => {
    await page.goto('/chat')
    await expect(page).toHaveURL(at('/?full=list'))
    const dock = page.getByTestId('dock')
    await expect(dock).toHaveAttribute('data-position', 'expanded')
    await expect(dock.getByTestId('dock-maximised-bar')).toContainText('Conversations')
    await dock.getByTestId('dock-conversations').getByRole('button', { name: 'Back beside the page' }).click()
    await expect(page).toHaveURL(at('/'))
    await expect(dock).toHaveAttribute('data-position', 'docked')
  })
})

const TASK_KEY = process.env.E2E_TASK_KEY

test.describe('a task has no box of its own @SC-976', () => {
  test('Talk about this task puts the task’s conversation in the chat panel', async ({ page }) => {
    test.skip(!TASK_KEY, 'needs a task: set E2E_TASK_KEY (as taskDelete.spec.ts does)')
    // The seeded task belongs to a project the member is not in: the admin sees it.
    await signIn(page, ADMIN)
    await page.goto(`/tasks/${TASK_KEY}`)
    await expect(page.getByTestId('task-thread')).toHaveCount(0)
    const talk = page.getByRole('button', { name: 'Talk about this task' })
    await expect(talk).toBeVisible()
    if (await talk.isDisabled()) return // no agent on the task: the button says why on hover
    await talk.click()
    const dock = page.getByRole('complementary', { name: 'Conversation' })
    await expect(dock.getByRole('textbox').last()).toBeVisible()
  })

  test('a new conversation started while the panel is hidden over an open one opens the panel with it; Discard puts Chat back', async ({ page }) => {
    const id = process.env.E2E_CONVERSATION_ID
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await page.goto(`/space?c=${id}`)
    const dock = page.getByTestId('dock')
    await expect(dock).toHaveAttribute('data-position', 'docked')
    await chat(page)
    await expect(dock).toHaveAttribute('data-position', 'collapsed')
    await page.getByRole('navigation', { name: 'You and your conversations' }).getByRole('button', { name: /^New conversation/ }).click()
    await expect(dock.getByTestId('dock-draft')).toBeVisible()
    await expect(dock).toHaveAttribute('data-position', 'docked')
    // The box takes the caret once its agents are read: slow under a full run's load.
    await expect(dock.getByTestId('dock-draft').getByRole('textbox', { name: 'Ask any agent…' })).toBeFocused()
    // Esc never discards a draft; Discard does, and Chat shows the open conversation again.
    await page.keyboard.press('Escape')
    await expect(dock.getByTestId('dock-draft')).toBeVisible()
    await dock.getByTestId('dock-draft').getByRole('button', { name: 'Discard' }).click()
    await expect(dock.getByTestId('dock-draft')).toHaveCount(0)
    await expect(dock).toHaveAttribute('data-view', 'chat')
  })
})
