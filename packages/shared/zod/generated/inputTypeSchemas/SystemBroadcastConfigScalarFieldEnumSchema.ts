import { z } from 'zod';

export const SystemBroadcastConfigScalarFieldEnumSchema = z.enum(['id','senderName','welcomeEnabled','welcomeSendToChat','welcomeSubject','welcomeBody','telegramUrl','telegramLabel','xUrl','xLabel','bonusCredits','updatedAt']);

export default SystemBroadcastConfigScalarFieldEnumSchema;
