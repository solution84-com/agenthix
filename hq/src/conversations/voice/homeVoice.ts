/**
 * Voice is spoken and heard on the home's speech access (adr-0208): only a member with the home's own authority takes
 * live voice there. Dictation and Read aloud work for anyone, on the home's access for such a member and on their own
 * for any other (speechTokenAction.ts, listen.ts). Kept apart from listen.ts so the voice service does not import the
 * read-aloud path.
 */
import { actsInHome } from '../members/reading'

/** Why live voice is refused to a member without the home's own authority. */
export const NOT_VOICED_HERE = "Voice here is only for people who can access this conversation's place. Dictation and Read aloud still work."

export async function mayUseHomeVoice(conversation: { home: string; projectId: string | null; openedById: string }, userId: string): Promise<boolean> {
  return actsInHome(conversation, userId)
}
