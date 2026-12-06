-- Add AdBanner and AdBannerSettings tables for admin-managed feed ad cards
CREATE TABLE IF NOT EXISTS "AdBanner" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL DEFAULT '',
    "badgeText" TEXT NOT NULL DEFAULT 'Ad',
    "ctaText" TEXT NOT NULL DEFAULT 'Open',
    "targetUrl" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "clicksCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBanner_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AdBanner_isActive_sortOrder_idx" ON "AdBanner"("isActive", "sortOrder");

CREATE TABLE IF NOT EXISTS "AdBannerSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "intervalProfiles" INTEGER NOT NULL DEFAULT 10,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBannerSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AdBannerSettings" ("id", "intervalProfiles", "updatedAt")
VALUES ('default', 10, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
