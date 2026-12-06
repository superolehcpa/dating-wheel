-- DatingWheel official system broadcasts, auto-welcome letter, styled action buttons, and social bonus claims
ALTER TABLE "MailMessage"
  ADD COLUMN IF NOT EXISTS "isOfficial" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "campaignKey" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "buttons" JSONB;

CREATE TABLE IF NOT EXISTS "SystemBroadcastConfig" (
  "id" TEXT NOT NULL,
  "senderName" TEXT NOT NULL DEFAULT 'DatingWheel',
  "welcomeEnabled" BOOLEAN NOT NULL DEFAULT true,
  "welcomeSendToChat" BOOLEAN NOT NULL DEFAULT false,
  "welcomeSubject" TEXT NOT NULL DEFAULT 'Welcome to DatingWheel! Claim +20 Bonus Credits',
  "welcomeBody" TEXT NOT NULL DEFAULT E'Welcome to DatingWheel! Glad to have you on the platform.\n\nTo get +20 bonus credits on your balance, subscribe to our official Telegram channel and follow us on X below, then click Claim +20 Credits.',
  "telegramUrl" TEXT NOT NULL DEFAULT 'https://t.me/DatingWheel',
  "telegramLabel" TEXT NOT NULL DEFAULT 'Subscribe to Telegram',
  "xUrl" TEXT NOT NULL DEFAULT 'https://x.com/DatingWheel',
  "xLabel" TEXT NOT NULL DEFAULT 'Follow on X',
  "bonusCredits" INTEGER NOT NULL DEFAULT 20,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SystemBroadcastConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MailBonusClaim" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "campaignKey" TEXT NOT NULL,
  "mailId" TEXT,
  "clickedKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "credits" INTEGER NOT NULL DEFAULT 0,
  "claimedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MailBonusClaim_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MailBonusClaim_profileId_campaignKey_key"
  ON "MailBonusClaim"("profileId", "campaignKey");
CREATE INDEX IF NOT EXISTS "MailBonusClaim_profileId_idx"
  ON "MailBonusClaim"("profileId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MailBonusClaim_profileId_fkey'
  ) THEN
    ALTER TABLE "MailBonusClaim"
      ADD CONSTRAINT "MailBonusClaim_profileId_fkey"
      FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
