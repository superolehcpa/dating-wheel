import { z } from 'zod';

export const CreditOrderScalarFieldEnumSchema = z.enum(['id','profileId','packageId','packageName','credits','amountCents','starsAmount','currency','provider','status','invoiceUrl','telegramPaymentChargeId','telegramUserId','paidAt','createdAt']);

export default CreditOrderScalarFieldEnumSchema;
