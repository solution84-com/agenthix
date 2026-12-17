import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER } from './fixtures/auth'
import { at } from './fixtures/address'
import { LIVE } from './fixtures/waits'

// The app shell on a wide screen: the navigation, the Notifications and Runs panels, the screen bar,
// light by default. Pure UI behaviour only the browser proves. Every test signs in as the seeded
// e2e admin (see e2e/README.md). The phone shell is in mobile-responsive.spec.ts.

test.use({ viewport: { width: 1280, height: 800 } })

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** The right rail: you, Manage, your conversations, Notifications and Runs (polish round 1, G3). */
const rightRail = (page: Page) => page.getByRole('navigation', { name: 'You and your conversations' })

/** A test that signs in as someone else itself: the administrator's sign-in and Home would be loaded for nothing. */
const SIGNS_IN_ITSELF = { annotation: { type: 'signs in itself' } }

test.beforeEach(async ({ page }, info) => {
  if (info.annotations.some((a) => a.type === SIGNS_IN_ITSELF.annotation.type)) return
  await signIn(page, ADMIN)
  await page.goto('/')
  await expect(nav(page)).toBeVisible()
})

test.describe('after sign-in a person lands on Home @SC-010', () => {
  test('Home greets the person, and the dashboard is not at the root', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByText('Daily operations snapshot')).toHaveCount(0)
  })
})

test.describe('the rail @SC-011', () => {
  test('lists the places alone; you, Manage, your conversations and the glances are on the right rail @SC-1045 @SC-2536', async ({ page }) => {
    const n = nav(page)
    for (const place of ['Home', 'Spaces', 'Roadmap', 'Projects', 'Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines', 'Workrooms', 'Agents']) {
      await expect(n.getByRole('link', { name: new RegExp(`^${place}`) })).toBeVisible()
    }
    // Chat is the right rail's on a computer (polish round 1, F6); the left rail has no foot.
    await expect(n.getByRole('link', { name: 'Chat', exact: true })).toHaveCount(0)
    await expect(n.getByTestId('sidebar-foot')).toHaveCount(0)
    // Library is a card on the organisation page, not a place (L1).
    await expect(n.getByRole('link', { name: /^Library/ })).toHaveCount(0)
    // Pinned projects lead the Projects list, not the rail; the rail does not collapse.
    await expect(n.getByRole('region', { name: 'Pinned' })).toHaveCount(0)
    await expect(n.getByRole('button', { name: /navigation$/ })).toHaveCount(0)
    expect((await n.boundingBox())!.width).toBe(56)
    const right = rightRail(page)
    await expect(right.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '/admin')
    for (const item of [/^Chat/, /^Conversations/, /^New conversation/, /^Notifications/, /^Runs/]) {
      await expect(right.getByRole('button', { name: item })).toBeVisible()
    }
    await expect(n.getByRole('link', { name: 'Organisation' })).toHaveCount(0)
    await right.getByRole('button', { name: /, account menu$/ }).click()
    const menu = page.getByRole('menu', { name: 'Account' })
    await expect(menu.getByRole('menuitem', { name: 'Your settings' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Your space' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Organisation' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /theme$/ })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /^Help and the guide/ })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(right.getByRole('button', { name: /, account menu$/ })).toBeFocused()
    // Retired from the navigation (their pages stay for links).
    for (const gone of ['Dashboard', 'My tasks', 'Products', 'Programs']) {
      await expect(n.getByRole('link', { name: gone, exact: true })).toHaveCount(0)
    }
  })

  test('there is no global top bar and no global right panel', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Agent activity' })).toHaveCount(0)
    await expect(page.getByTestId('screen-bar')).toBeVisible()
    await expect(page.getByTestId('mobile-header')).toBeHidden()
  })
})

test.describe('the navigation highlights the current place @SC-150', () => {
  test('Projects is current on the list; Your tasks on /tasks', async ({ page }) => {
    await page.goto('/projects')
    await expect(nav(page).getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page')
    await page.goto('/tasks')
    await expect(nav(page).getByRole('link', { name: /^Your tasks/ })).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).getByRole('link', { name: 'Projects' })).not.toHaveAttribute('aria-current', 'page')
  })
})

test.describe('the screen bar and its breadcrumb @SC-152', () => {
  test('crumbs with a link navigate without a reload; the last crumb is the current page', async ({ page }) => {
    await page.goto('/tasks?view=done')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs.getByRole('link', { name: 'Home' })).toBeVisible()
    await expect(crumbs.getByText('Done')).toHaveAttribute('aria-current', 'page')
    await page.evaluate(() => { (window as unknown as { __kept: boolean }).__kept = true })
    await crumbs.getByRole('link', { name: 'Tasks' }).click()
    await expect(page).toHaveURL(at('/tasks'))
    // The page was not reloaded: the marker set before the click is still there.
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true)
  })
})

test.describe('a page header shows its title and subtitle @SC-153', () => {
  test('Projects has a title, a subtitle and its action', async ({ page }) => {
    await page.goto('/projects')
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible()
    await expect(page.getByText('The projects you are in, and others whose tasks you can see')).toBeVisible()
    await expect(page.getByTestId('shell-screen').getByRole('button', { name: 'New project', exact: true })).toBeVisible()
  })
})

test.describe('the Notifications and Runs panels @SC-014', () => {
  test('each floats from the right rail, one at a time, and Escape closes it on the same screen', async ({ page }) => {
    await page.goto('/projects')
    const panel = page.getByTestId('shell-panel')
    await rightRail(page).getByRole('button', { name: /^Notifications/ }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Notifications')
    await expect(page).toHaveURL(/panel=notifications/)
    // The other button switches to its panel.
    await rightRail(page).getByRole('button', { name: /^Runs/ }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Runs')
    await expect(page).toHaveURL(/panel=runs/)
    await expect(page.getByTestId('shell-panel')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(page).toHaveURL(/\/projects(\?|$)/)
    await expect(page).not.toHaveURL(/panel=/)
  })

  test('its close button and a click outside it close it', async ({ page }) => {
    await page.goto('/projects')
    await rightRail(page).getByRole('button', { name: /^Notifications/ }).click()
    await page.getByRole('button', { name: 'Close the panel' }).click()
    await expect(page.getByTestId('shell-panel')).toHaveCount(0)
    await rightRail(page).getByRole('button', { name: /^Runs/ }).click()
    // Just to the left of the panel, which floats against the right rail.
    const panel = (await page.getByTestId('shell-panel').boundingBox())!
    const dismiss = page.getByTestId('shell-panel-dismiss')
    const layer = (await dismiss.boundingBox())!
    await dismiss.click({ position: { x: panel.x - 40 - layer.x, y: 400 - layer.y } })
    await expect(page.getByTestId('shell-panel')).toHaveCount(0)
  })

  test('a deep link (?panel=runs) opens the panel on load', async ({ page }) => {
    await page.goto('/projects?panel=runs')
    await expect(page.getByTestId('shell-panel')).toHaveAttribute('aria-label', 'Runs')
  })
})

test.describe('the panel buttons count what needs the person @SC-154', () => {
  test('a count shows only when there is something to count, and the label says it', async ({ page }) => {
    for (const [name, id] of [['Notifications', 'notifications-count'], ['Runs', 'runs-count']] as const) {
      const button = rightRail(page).getByRole('button', { name: new RegExp(`^${name}`) })
      const badge = button.getByTestId(id)
      if (await badge.count()) {
        const label = (await button.getAttribute('aria-label')) ?? ''
        expect(label).toMatch(new RegExp(`^${name}, .*\\d`))
      } else {
        // Runs names what is running even with nothing waiting; neither says anything needs the person.
        expect((await button.getAttribute('aria-label')) ?? '').not.toMatch(/need you|to look at/)
      }
    }
  })
})

test.describe('an unknown run opens "Session not found" in the Runs panel @SC-156', () => {
  test('?runs=<unknown id> shows the not-found state', async ({ page }) => {
    await page.goto('/?runs=does-not-exist')
    await expect(page.getByTestId('shell-panel')).toHaveAttribute('aria-label', 'Runs')
    // The panel shows Loading… while the read retries, then the not-found state.
    await expect(page.getByText('Session not found')).toBeVisible({ timeout: 20_000 })
  })
})

test.describe('hq is light by default @SC-489', () => {
  test('no dark theme attribute until the person chooses dark', async ({ page }) => {
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark')
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const [r, g, b] = (bg.match(/\d+/g) ?? ['0', '0', '0']).map(Number)
    expect((r + g + b) / 3).toBeGreaterThan(200)
  })
})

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
