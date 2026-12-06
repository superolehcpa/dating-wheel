import { z } from 'zod';

/////////////////////////////////////////
// CREDIT PACKAGE SCHEMA
/////////////////////////////////////////

export const CreditPackageSchema = z.object({
  id: z.cuid(),
  slug: z.string(),
  name: z.string(),
  credits: z.number().int(),
  priceCents: z.number().int(),
  starsPrice: z.number().int(),
  originalPriceCents: z.number().int().nullable(),
  discountPercent: z.number().int().nullable(),
  badge: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})

export type CreditPackage = z.infer<typeof CreditPackageSchema>

export default CreditPackageSchema;
