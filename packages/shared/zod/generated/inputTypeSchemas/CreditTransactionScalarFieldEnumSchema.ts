import { z } from 'zod';

export const CreditTransactionScalarFieldEnumSchema = z.enum(['id','profileId','amount','balanceAfter','type','description','createdAt']);

export default CreditTransactionScalarFieldEnumSchema;
