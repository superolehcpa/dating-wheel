ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "accountSource" TEXT NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS "agencyName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "isFreeAccount" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "revenueSharePct" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS "earnedCredits" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "ProfileEarning" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "payerId" TEXT NOT NULL,
  "actionType" TEXT NOT NULL,
  "spentCredits" INTEGER NOT NULL,
  "sharePct" INTEGER NOT NULL,
  "earnedCredits" INTEGER NOT NULL,
  "sourceType" TEXT NOT NULL DEFAULT 'direct',
  "agencyName" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProfileEarning_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProfileEarning_profileId_createdAt_idx" ON "ProfileEarning"("profileId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProfileEarning_payerId_createdAt_idx" ON "ProfileEarning"("payerId", "createdAt");

ALTER TABLE "ProfileEarning"
  DROP CONSTRAINT IF EXISTS "ProfileEarning_profileId_fkey",
  ADD CONSTRAINT "ProfileEarning_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProfileEarning"
  DROP CONSTRAINT IF EXISTS "ProfileEarning_payerId_fkey",
  ADD CONSTRAINT "ProfileEarning_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
