import { z } from 'zod';

/////////////////////////////////////////
// CREDIT ORDER SCHEMA
/////////////////////////////////////////

export const CreditOrderSchema = z.object({
  id: z.cuid(),
  profileId: z.string(),
  packageId: z.string().nullable(),
  packageName: z.string(),
  credits: z.number().int(),
  amountCents: z.number().int(),
  starsAmount: z.number().int().nullable(),
  currency: z.string(),
  provider: z.string(),
  status: z.string(),
  invoiceUrl: z.string().nullable(),
  telegramPaymentChargeId: z.string().nullable(),
  telegramUserId: z.string().nullable(),
  paidAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export type CreditOrder = z.infer<typeof CreditOrderSchema>

export default CreditOrderSchema;
