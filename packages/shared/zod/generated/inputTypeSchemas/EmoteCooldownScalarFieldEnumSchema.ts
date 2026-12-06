import { z } from 'zod';

export const EmoteCooldownScalarFieldEnumSchema = z.enum(['id','profileId','emoteKey','lastUsedAt']);

export default EmoteCooldownScalarFieldEnumSchema;
