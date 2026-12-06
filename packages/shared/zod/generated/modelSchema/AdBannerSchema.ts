import { z } from 'zod';

/////////////////////////////////////////
// AD BANNER SCHEMA
/////////////////////////////////////////

export const AdBannerSchema = z.object({
  id: z.cuid(),
  title: z.string(),
  subtitle: z.string(),
  badgeText: z.string(),
  ctaText: z.string(),
  showBadge: z.boolean(),
  showTitle: z.boolean(),
  showCta: z.boolean(),
  targetUrl: z.string(),
  imageUrl: z.string(),
  imagePath: z.string(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  clicksCount: z.number().int(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})

export type AdBanner = z.infer<typeof AdBannerSchema>

export default AdBannerSchema;
