import { z } from 'zod';

/////////////////////////////////////////
// SYSTEM BROADCAST CONFIG SCHEMA
/////////////////////////////////////////

export const SystemBroadcastConfigSchema = z.object({
  id: z.string(),
  senderName: z.string(),
  welcomeEnabled: z.boolean(),
  welcomeSendToChat: z.boolean(),
  welcomeSubject: z.string(),
  welcomeBody: z.string(),
  telegramUrl: z.string(),
  telegramLabel: z.string(),
  xUrl: z.string(),
  xLabel: z.string(),
  bonusCredits: z.number().int(),
  updatedAt: z.coerce.date(),
})

export type SystemBroadcastConfig = z.infer<typeof SystemBroadcastConfigSchema>

export default SystemBroadcastConfigSchema;
