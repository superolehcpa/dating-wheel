import { z } from 'zod';

export const InventoryItemScalarFieldEnumSchema = z.enum(['id','profileId','emoteKey','quantity','timesUsed','obtainedAt','updatedAt']);

export default InventoryItemScalarFieldEnumSchema;
