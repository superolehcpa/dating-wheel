import { z } from 'zod';

export const MailBonusClaimScalarFieldEnumSchema = z.enum(['id','profileId','campaignKey','mailId','clickedKeys','credits','claimedAt','createdAt']);

export default MailBonusClaimScalarFieldEnumSchema;
