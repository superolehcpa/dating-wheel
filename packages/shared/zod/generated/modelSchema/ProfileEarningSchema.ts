import { z } from 'zod';

/////////////////////////////////////////
// PROFILE EARNING SCHEMA
/////////////////////////////////////////

export const ProfileEarningSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  payerId: z.string(),
  actionType: z.string(),
  spentCredits: z.number().int(),
  sharePct: z.number().int(),
  earnedCredits: z.number().int(),
  sourceType: z.string(),
  agencyName: z.string(),
  description: z.string(),
  createdAt: z.coerce.date(),
})

export type ProfileEarning = z.infer<typeof ProfileEarningSchema>

export default ProfileEarningSchema;
