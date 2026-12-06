-- Add optional password hash for direct email/password signup & login without email magic links
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
