import { z } from 'zod';

/////////////////////////////////////////
// CREDIT TRANSACTION SCHEMA
/////////////////////////////////////////

export const CreditTransactionSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  amount: z.number().int(),
  balanceAfter: z.number().int(),
  type: z.string(),
  description: z.string(),
  createdAt: z.coerce.date(),
})

export type CreditTransaction = z.infer<typeof CreditTransactionSchema>

export default CreditTransactionSchema;
