-- Enforce 6-hour per-emote cooldowns per profile

CREATE TABLE IF NOT EXISTS "EmoteCooldown" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "emoteKey" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmoteCooldown_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmoteCooldown_profileId_emoteKey_key" ON "EmoteCooldown"("profileId", "emoteKey");
CREATE INDEX IF NOT EXISTS "EmoteCooldown_profileId_idx" ON "EmoteCooldown"("profileId");

DO $$ BEGIN
    ALTER TABLE "EmoteCooldown" ADD CONSTRAINT "EmoteCooldown_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
