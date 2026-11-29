-- ── usage purpose listener
-- The light model's calls (voice listening and the recap) are costed under their own purpose.
ALTER TYPE "UsagePurpose" ADD VALUE 'listener';


-- ── conversation voice recap
-- The voice recap: under 100 words on where the conversation is, written after each reply, read by the light model.
ALTER TABLE "Conversation" ADD COLUMN "voiceRecap" TEXT;


-- ── usage purpose backchannel
-- The hum service's calls (the backchannel's kind and tone) are costed under their own purpose.
ALTER TYPE "UsagePurpose" ADD VALUE 'backchannel';


-- ── user settings voice layers
-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "voiceExpressiveTone" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "voiceHums" BOOLEAN NOT NULL DEFAULT true;


