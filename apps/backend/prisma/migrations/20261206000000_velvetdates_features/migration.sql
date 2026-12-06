-- AlterTable Profile
ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "isVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "videoCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "bodyType" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "englishLevel" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "lookingFor" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "personalityType" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "traits" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "hobbies" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "credits" INTEGER NOT NULL DEFAULT 20;

-- CreateTable FavoriteProfile
CREATE TABLE "FavoriteProfile" (
  "id" TEXT NOT NULL,
  "fromId" TEXT NOT NULL,
  "toId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FavoriteProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FavoriteProfile_fromId_toId_key" ON "FavoriteProfile"("fromId", "toId");
CREATE INDEX "FavoriteProfile_fromId_createdAt_idx" ON "FavoriteProfile"("fromId", "createdAt");

ALTER TABLE "FavoriteProfile"
  ADD CONSTRAINT "FavoriteProfile_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "FavoriteProfile_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable CreditPackage
CREATE TABLE "CreditPackage" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "credits" INTEGER NOT NULL,
  "priceCents" INTEGER NOT NULL,
  "originalPriceCents" INTEGER,
  "discountPercent" INTEGER,
  "badge" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditPackage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreditPackage_slug_key" ON "CreditPackage"("slug");

-- CreateTable CreditTariff
CREATE TABLE "CreditTariff" (
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "credits" INTEGER NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'cr',
  "note" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditTariff_pkey" PRIMARY KEY ("key")
);

-- CreateTable CreditTransaction
CREATE TABLE "CreditTransaction" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditTransaction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CreditTransaction_profileId_createdAt_idx" ON "CreditTransaction"("profileId", "createdAt");
ALTER TABLE "CreditTransaction"
  ADD CONSTRAINT "CreditTransaction_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable CreditOrder
CREATE TABLE "CreditOrder" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "packageId" TEXT,
  "packageName" TEXT NOT NULL,
  "credits" INTEGER NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "status" TEXT NOT NULL DEFAULT 'paid',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CreditOrder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CreditOrder_profileId_createdAt_idx" ON "CreditOrder"("profileId", "createdAt");
ALTER TABLE "CreditOrder"
  ADD CONSTRAINT "CreditOrder_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable MailMessage
CREATE TABLE "MailMessage" (
  "id" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "imagePaths" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "isUnlocked" BOOLEAN NOT NULL DEFAULT false,
  "unlockedAt" TIMESTAMP(3),
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MailMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MailMessage_senderId_createdAt_idx" ON "MailMessage"("senderId", "createdAt");
CREATE INDEX "MailMessage_recipientId_createdAt_idx" ON "MailMessage"("recipientId", "createdAt");
ALTER TABLE "MailMessage"
  ADD CONSTRAINT "MailMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "MailMessage_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
