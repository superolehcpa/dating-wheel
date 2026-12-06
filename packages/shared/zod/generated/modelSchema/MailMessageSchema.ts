import { z } from 'zod';

/////////////////////////////////////////
// MAIL MESSAGE SCHEMA
/////////////////////////////////////////

export const MailMessageSchema = z.object({
  id: z.cuid(),
  senderId: z.string(),
  recipientId: z.string(),
  subject: z.string(),
  body: z.string(),
  imagePaths: z.string().array(),
  isOfficial: z.boolean(),
  campaignKey: z.string(),
  buttonsJson: z.string(),
  isUnlocked: z.boolean(),
  unlockedAt: z.coerce.date().nullable(),
  isRead: z.boolean(),
  createdAt: z.coerce.date(),
})

export type MailMessage = z.infer<typeof MailMessageSchema>

export default MailMessageSchema;
