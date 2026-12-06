import { z } from 'zod';

export const CreditPackageScalarFieldEnumSchema = z.enum(['id','slug','name','credits','priceCents','starsPrice','originalPriceCents','discountPercent','badge','isActive','sortOrder','createdAt','updatedAt']);

export default CreditPackageScalarFieldEnumSchema;
