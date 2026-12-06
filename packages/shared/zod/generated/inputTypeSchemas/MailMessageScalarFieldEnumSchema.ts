import { z } from 'zod';

export const MailMessageScalarFieldEnumSchema = z.enum(['id','senderId','recipientId','subject','body','imagePaths','isOfficial','campaignKey','buttonsJson','isUnlocked','unlockedAt','isRead','createdAt']);

export default MailMessageScalarFieldEnumSchema;
