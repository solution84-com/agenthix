import { test, expect, type Page } from '@playwright/test'
import { signIn, MEMBER } from './fixtures/auth'
import { at } from './fixtures/address'
import { LIVE } from './fixtures/waits'
import { SIGNS_IN_ITSELF, nav, rightRail, signInOnHome } from './fixtures/shell'

// The app shell on a wide screen, continued from shell.spec.ts: a place's sections as its menu beside the rail, the
// docked conversation, the right rail's views, and Manage organisation inside the shell. Every test signs in as the
// seeded e2e admin (see e2e/README.md) unless it signs in itself.

test.use({ viewport: { width: 1280, height: 800 } })

test.beforeEach(signInOnHome)

test.describe('a place’s sections are its menu beside the rail', () => {
  // A docked panel needs room beside an open dock: at 1280 px with the dock open it floats (panel-slot.md P14, T9),
  // so the panel's menu is read at 1440 px.
  test.use({ viewport: { width: 1440, height: 900 } })
  test('your space opens on Overview from its entry; a section opens from the panel; Talk starts a conversation in the dock @SC-1021 @SC-1024 @SC-1023', async ({ page }) => {
    // Before any space is opened, the rail's Spaces opens Your space.
    await nav(page).getByRole('link', { name: 'Spaces', exact: true }).click()
    await expect(page).toHaveURL(at('/space'))
    const sections = page.getByRole('navigation', { name: 'Your space menu' }).getByRole('list', { name: 'Your space sections' })
    await expect(sections.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('project-overview')).toBeVisible()
    await sections.getByRole('link', { name: /^Tasks/ }).click()
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await expect(sections.getByRole('link', { name: /^Tasks/ })).toHaveAttribute('aria-current', 'page')
    const dock = page.getByRole('complementary', { name: 'Conversation' })
    // The panel never fills itself: nothing is open in it until the person asks (polish round 1, F3).
    await expect(dock.getByTestId('dock-draft')).toHaveCount(0)
    // Tasks has its own Talk, in its heading beside New task. With no task yet, its empty state offers Talk too.
    await page.getByTestId('shell-screen').getByTestId('list-heading').getByRole('button', { name: 'Talk about tasks' }).click()
    const draft = dock.getByTestId('dock-draft')
    await expect(draft).toBeVisible()
    await expect(draft.getByTestId('draft-where')).toContainText('Your space')
    await expect(draft.getByRole('textbox', { name: 'Ask any agent…' })).toBeFocused()
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await expect(sections.getByRole('link', { name: /^Tasks/ })).toHaveAttribute('aria-current', 'page')
    await draft.getByRole('button', { name: 'Discard' }).click()
    await expect(draft).toHaveCount(0)
    await expect(dock).toBeVisible()
  })

  test('/chat opens the one conversation list, maximised over Home, and a former tool address opens that section of your space @SC-507 @SC-2533', async ({ page }) => {
    await page.goto('/chat')
    await expect(page).toHaveURL(at('/?full=list'))
    await expect(page.getByTestId('dock-conversations')).toBeVisible()
    await expect(page.getByTestId('place-menu')).toHaveCount(0)
    await page.goto('/chat?tool=automation')
    await expect(page).toHaveURL(at('/space?tool=automation'))
    await expect(page.getByRole('navigation', { name: 'Your space menu' }).getByRole('list', { name: 'Your space sections' }).getByRole('link', { name: /^Automation/ })).toHaveAttribute('aria-current', 'page')
  })
})

test.describe('the docked conversation', () => {
  test('a conversation’s address opens it in the dock beside its place, and it stays across pages, reload and Back @SC-1026 @SC-1027', SIGNS_IN_ITSELF, async ({ page }) => {
    const id = process.env.E2E_CONVERSATION_ID
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto(`/chat/t/${id}`)
    // Your space's conversations open beside Home: the Chat page is no longer a list of its own.
    await expect(page).toHaveURL(new RegExp(`/\\?c=${id}$`))
    const dock = page.getByRole('complementary', { name: 'Conversation' })
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
    await nav(page).getByRole('link', { name: /^Your tasks/ }).click()
    await expect(page).toHaveURL(new RegExp(`/tasks\\?c=${id}$`))
    await expect(dock).toBeVisible()
    await page.reload()
    await expect(dock.getByTestId('conversation-header')).toBeVisible(LIVE)
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/\\?c=${id}$`))
    await expect(dock).toBeVisible()
  })
})

test.describe('the right rail’s views', () => {
  const dockOf = (page: Page) => page.getByRole('complementary', { name: 'Conversation' })
  const rail = (page: Page) => page.getByRole('navigation', { name: 'You and your conversations' })

  test('Conversations is docked beside the page; a row opens in Chat; New keeps its draft while Chat shows; Discard ends it @SC-1035 @SC-2528 @SC-2532', SIGNS_IN_ITSELF, async ({ page }) => {
    const id = process.env.E2E_CONVERSATION_ID
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto(`/space?tool=tasks&c=${id}`)
    const dock = dockOf(page)
    await rail(page).getByRole('button', { name: /^Conversations/ }).click()
    const list = dock.getByTestId('dock-conversations')
    await expect(list.getByTestId('inbox-row').first()).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Conversations' })).toHaveCount(0)
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await list.locator(`[data-testid="inbox-row"][data-id="${id}"]`).click()
    await expect(page).toHaveURL(new RegExp(`/space\\?tool=tasks&c=${id}$`))
    await rail(page).getByRole('button', { name: /^New conversation/ }).click()
    const draft = dock.getByTestId('dock-draft')
    await expect(draft).toBeVisible()
    await expect(draft.getByTestId('draft-where')).toContainText('Your space')
    const box = draft.getByRole('textbox', { name: 'Ask any agent…' })
    await expect(box).toBeFocused()
    await box.fill('never sent')
    await page.keyboard.press('Escape')
    await expect(draft).toBeVisible()
    await rail(page).getByRole('button', { name: /^Chat/ }).click()
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
    await expect(rail(page).getByRole('button', { name: 'New conversation, a draft waits' })).toBeVisible()
    await rail(page).getByRole('button', { name: /^New conversation/ }).click()
    await expect(box).toHaveValue('never sent')
    await draft.getByRole('button', { name: 'Discard' }).click()
    await expect(draft).toHaveCount(0)
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
  })

  test('tap the lit item or ⌘J to hide; ⤢ maximises Chat with its own address, and Back restores it beside the page @SC-1032 @SC-1033 @SC-2525', SIGNS_IN_ITSELF, async ({ page }) => {
    const id = process.env.E2E_CONVERSATION_ID
    test.skip(!id, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')
    await signIn(page, MEMBER)
    await page.goto(`/space?c=${id}`)
    const dock = dockOf(page)
    const chat = rail(page).getByRole('button', { name: /^Chat/ })
    await expect(chat).toHaveAttribute('aria-pressed', 'true')
    await dock.getByRole('button', { name: 'Maximise' }).click()
    await expect(dock).toHaveAttribute('data-position', 'expanded')
    await expect(page).toHaveURL(new RegExp(`/space\\?c=${id}&full=chat$`))
    await expect(page.getByTestId('place-canvas')).toBeHidden()
    await expect(dock.getByTestId('dock-maximised-bar')).toContainText('Chat')
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/space\\?c=${id}$`))
    await expect(dock).toHaveAttribute('data-position', 'docked')
    await chat.click()
    await expect(dock).toHaveAttribute('data-position', 'collapsed')
    await expect(rail(page)).toBeVisible()
    await expect(dock.getByTestId('conversation-header')).toBeHidden()
    await expect(page).toHaveURL(at('/space'))
    await page.keyboard.press('ControlOrMeta+j')
    await expect(dock).toHaveAttribute('data-position', 'docked')
    // The address follows the panel a moment later: hidden again before it has, the two would cross.
    await expect(page).toHaveURL(new RegExp(`/space\\?c=${id}$`))
    // ⌘J again, from the page (the conversation's own box, which now has the caret, may keep the key to itself).
    await page.getByTestId('shell-screen').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('ControlOrMeta+j')
    await expect(dock).toHaveAttribute('data-position', 'collapsed')
    // Remembered: loaded again it stays hidden, and the address names no conversation. Loaded by its address, not
    // reloaded: on a loaded machine the address can still be catching up with the panel (an address naming the
    // conversation opens it), which is the hook's to fix, not this test's to wait out.
    await expect(page).toHaveURL(at('/space'))
    await page.goto('/space')
    await expect(dock).toHaveAttribute('data-position', 'collapsed', LIVE)
    await chat.click()
    await expect(dock.getByTestId('conversation-header')).toBeVisible()
  })
})

test.describe('Manage organisation, inside the shell (polish round 2, R2.1) @SC-2537', () => {
  test('both rails stay, its menu docks beside the left rail, the dock works there, and the lit Manage goes back', async ({ page }) => {
    await page.goto('/projects')
    await rightRail(page).getByRole('link', { name: 'Manage' }).click()
    await expect(page).toHaveURL(at('/admin'))
    const menu = page.getByRole('navigation', { name: 'Manage organisation menu' })
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('data-mode', 'docked')
    await expect(menu.getByRole('link', { name: /^Back to / })).toHaveCount(0)
    await expect(nav(page)).toBeVisible()
    await expect(page.getByTestId('screen-bar')).toContainText('Manage organisation')
    await menu.getByRole('link', { name: 'Teams' }).click()
    await expect(page).toHaveURL(at('/admin/teams'))
    await expect(menu.getByRole('link', { name: 'Teams' })).toHaveAttribute('aria-current', 'page')
    // The conversations dock and the glances work here as anywhere.
    await rightRail(page).getByRole('button', { name: /^Conversations/ }).click()
    await expect(page.getByTestId('dock-conversations')).toBeVisible()
    await rightRail(page).getByRole('button', { name: /^Runs/ }).click()
    await expect(page.getByTestId('shell-panel')).toHaveAttribute('aria-label', 'Runs')
    await page.keyboard.press('Escape')
    // Lit, Manage leaves for the page the person came from.
    await rightRail(page).getByRole('link', { name: /^Manage/ }).click()
    await expect(page).toHaveURL(/\/projects(\?|$)/)
    await expect(page.getByRole('navigation', { name: 'Manage organisation menu' })).toHaveCount(0)
  })

  test('a left-rail place, or Back, leaves it too', async ({ page }) => {
    await page.goto('/tasks')
    await page.goto('/admin/people')
    await expect(page.getByRole('navigation', { name: 'Manage organisation menu' })).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(/\/tasks(\?|$)/)
    await page.goto('/admin')
    await nav(page).getByRole('link', { name: 'Home' }).click()
    await expect(page).toHaveURL(at('/'))
    await expect(page.getByRole('navigation', { name: 'Manage organisation menu' })).toHaveCount(0)
  })

  test('someone who is not an admin still cannot open it', SIGNS_IN_ITSELF, async ({ page }) => {
    await signIn(page, MEMBER)
    await page.goto('/admin')
    await expect(page.getByText('Only organisation admins can manage the organisation.', { exact: false })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Manage organisation menu' })).toHaveCount(0)
  })
})
