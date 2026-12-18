import { expect, test } from '@playwright/test'
import { capture } from './capture'

// screenshot:chat-conversation — one of Sam's conversations with Kernel, picked from Conversations on the right rail and open beside Home.
test('chat-conversation', async ({ page }) => {
  await capture(page, {
    path: '/',
    before: async (p) => {
      await p.getByRole('navigation', { name: 'You and your conversations' }).getByRole('button', { name: /^Conversations/ }).click()
      await p.getByTestId('inbox-row').filter({ hasText: 'Plan a first week for the new website' }).click()
    },
    ready: (p) => expect(p.getByRole('complementary', { name: 'Conversation' }).getByTestId('agent-block').getByText('watch for broken links each morning', { exact: false })).toBeVisible(),
  })
})
