import { z } from 'zod';

/////////////////////////////////////////
// CREDIT TARIFF SCHEMA
/////////////////////////////////////////

export const CreditTariffSchema = z.object({
  key: z.string(),
  label: z.string(),
  category: z.string(),
  credits: z.number().int(),
  unit: z.string(),
  note: z.string().nullable(),
  sortOrder: z.number().int(),
  updatedAt: z.coerce.date(),
})

export type CreditTariff = z.infer<typeof CreditTariffSchema>

export default CreditTariffSchema;
