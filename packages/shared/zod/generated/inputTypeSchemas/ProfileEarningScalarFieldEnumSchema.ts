import { z } from 'zod';

export const ProfileEarningScalarFieldEnumSchema = z.enum(['id','profileId','payerId','actionType','spentCredits','sharePct','earnedCredits','sourceType','agencyName','description','createdAt']);

export default ProfileEarningScalarFieldEnumSchema;
