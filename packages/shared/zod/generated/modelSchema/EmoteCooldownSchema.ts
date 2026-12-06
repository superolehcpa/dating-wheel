import { z } from 'zod';

/////////////////////////////////////////
// EMOTE COOLDOWN SCHEMA
/////////////////////////////////////////

export const EmoteCooldownSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  emoteKey: z.string(),
  lastUsedAt: z.coerce.date(),
})

export type EmoteCooldown = z.infer<typeof EmoteCooldownSchema>

export default EmoteCooldownSchema;
