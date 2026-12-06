-- Convert MailMessage.buttons JSONB to plain TEXT buttonsJson so zod-prisma-types stays browser-safe
ALTER TABLE "MailMessage"
  ADD COLUMN IF NOT EXISTS "buttonsJson" TEXT NOT NULL DEFAULT '[]';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'MailMessage' AND column_name = 'buttons'
  ) THEN
    UPDATE "MailMessage"
      SET "buttonsJson" = COALESCE("buttons"::text, '[]')
      WHERE "buttons" IS NOT NULL;
    ALTER TABLE "MailMessage" DROP COLUMN "buttons";
  END IF;
END $$;
