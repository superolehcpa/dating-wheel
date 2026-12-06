import { z } from 'zod';

/////////////////////////////////////////
// MAIL BONUS CLAIM SCHEMA
/////////////////////////////////////////

export const MailBonusClaimSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  campaignKey: z.string(),
  mailId: z.string().nullable(),
  clickedKeys: z.string().array(),
  credits: z.number().int(),
  claimedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export type MailBonusClaim = z.infer<typeof MailBonusClaimSchema>

export default MailBonusClaimSchema;
