ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS "profileKind" TEXT NOT NULL DEFAULT 'client';

-- Backfill existing showcase models while keeping clients, admin, and agency owner accounts separated
UPDATE "Profile"
SET "profileKind" = 'model'
WHERE ("isVerified" = true OR "accountSource" = 'agency' OR "agencyOwnerId" IS NOT NULL)
  AND "userId" NOT IN (
    SELECT id FROM "User"
    WHERE email = 'me@example.org'
       OR email = 'max@velvet.local'
       OR email = 'system@opencupid.local'
       OR "isAgency" = true
  );

CREATE INDEX IF NOT EXISTS "Profile_profileKind_idx" ON "Profile"("profileKind");
