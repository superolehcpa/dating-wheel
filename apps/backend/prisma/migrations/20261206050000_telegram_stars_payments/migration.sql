-- Add Telegram Stars (XTR) price and payment metadata to CreditPackage and CreditOrder

ALTER TABLE "CreditPackage"
ADD COLUMN IF NOT EXISTS "starsPrice" INTEGER NOT NULL DEFAULT 50;

UPDATE "CreditPackage" SET "starsPrice" = 25 WHERE "slug" = 'starter';
UPDATE "CreditPackage" SET "starsPrice" = 100 WHERE "slug" = 'popular';
UPDATE "CreditPackage" SET "starsPrice" = 250 WHERE "slug" = 'vip';

ALTER TABLE "CreditOrder"
ADD COLUMN IF NOT EXISTS "starsAmount" INTEGER,
ADD COLUMN IF NOT EXISTS "provider" TEXT NOT NULL DEFAULT 'telegram_stars',
ADD COLUMN IF NOT EXISTS "invoiceUrl" TEXT,
ADD COLUMN IF NOT EXISTS "telegramPaymentChargeId" TEXT,
ADD COLUMN IF NOT EXISTS "telegramUserId" TEXT,
ADD COLUMN IF NOT EXISTS "paidAt" TIMESTAMP(3);

ALTER TABLE "CreditOrder"
ALTER COLUMN "currency" SET DEFAULT 'XTR',
ALTER COLUMN "status" SET DEFAULT 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS "CreditOrder_telegramPaymentChargeId_key"
ON "CreditOrder"("telegramPaymentChargeId");
