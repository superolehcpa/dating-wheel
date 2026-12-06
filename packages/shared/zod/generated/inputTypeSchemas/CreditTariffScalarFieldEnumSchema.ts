import { z } from 'zod';

export const CreditTariffScalarFieldEnumSchema = z.enum(['key','label','category','credits','unit','note','sortOrder','updatedAt']);

export default CreditTariffScalarFieldEnumSchema;
