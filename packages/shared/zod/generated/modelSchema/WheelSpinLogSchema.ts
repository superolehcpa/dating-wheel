import { z } from 'zod';

/////////////////////////////////////////
// WHEEL SPIN LOG SCHEMA
/////////////////////////////////////////

export const WheelSpinLogSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  emoteKey: z.string(),
  costCredits: z.number().int(),
  createdAt: z.coerce.date(),
})

export type WheelSpinLog = z.infer<typeof WheelSpinLogSchema>

export default WheelSpinLogSchema;
