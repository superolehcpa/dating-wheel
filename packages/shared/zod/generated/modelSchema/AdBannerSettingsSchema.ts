import { z } from 'zod';

/////////////////////////////////////////
// AD BANNER SETTINGS SCHEMA
/////////////////////////////////////////

export const AdBannerSettingsSchema = z.object({
  id: z.string(),
  intervalProfiles: z.number().int(),
  updatedAt: z.coerce.date(),
})

export type AdBannerSettings = z.infer<typeof AdBannerSettingsSchema>

export default AdBannerSettingsSchema;
