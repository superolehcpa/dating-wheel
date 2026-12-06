import { z } from 'zod';

export const AdBannerScalarFieldEnumSchema = z.enum(['id','title','subtitle','badgeText','ctaText','showBadge','showTitle','showCta','targetUrl','imageUrl','imagePath','isActive','sortOrder','clicksCount','createdAt','updatedAt']);

export default AdBannerScalarFieldEnumSchema;
