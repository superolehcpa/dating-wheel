CREATE TABLE IF NOT EXISTS "InventoryItem" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "emoteKey" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "timesUsed" INTEGER NOT NULL DEFAULT 0,
  "obtainedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_profileId_emoteKey_key" ON "InventoryItem"("profileId", "emoteKey");
CREATE INDEX IF NOT EXISTS "InventoryItem_profileId_idx" ON "InventoryItem"("profileId");

ALTER TABLE "InventoryItem"
  ADD CONSTRAINT "InventoryItem_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WheelSpinLog" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "emoteKey" TEXT NOT NULL,
  "costCredits" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WheelSpinLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WheelSpinLog_profileId_createdAt_idx" ON "WheelSpinLog"("profileId", "createdAt");

ALTER TABLE "WheelSpinLog"
  ADD CONSTRAINT "WheelSpinLog_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
