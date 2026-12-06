import { z } from 'zod';

/////////////////////////////////////////
// INVENTORY ITEM SCHEMA
/////////////////////////////////////////

export const InventoryItemSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  emoteKey: z.string(),
  quantity: z.number().int(),
  timesUsed: z.number().int(),
  obtainedAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})

export type InventoryItem = z.infer<typeof InventoryItemSchema>

export default InventoryItemSchema;
