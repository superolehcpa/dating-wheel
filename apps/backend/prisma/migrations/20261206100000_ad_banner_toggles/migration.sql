-- Add toggle flags to show or hide Ad badge, title, and CTA button independently on ad banner cards
ALTER TABLE "AdBanner" ADD COLUMN IF NOT EXISTS "showBadge" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdBanner" ADD COLUMN IF NOT EXISTS "showTitle" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdBanner" ADD COLUMN IF NOT EXISTS "showCta" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdBanner" ALTER COLUMN "title" SET DEFAULT '';
