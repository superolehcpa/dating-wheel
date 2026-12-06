import { z } from 'zod';

/////////////////////////////////////////
// FAVORITE PROFILE SCHEMA
/////////////////////////////////////////

export const FavoriteProfileSchema = z.object({
  id: z.cuid(),
  fromId: z.string(),
  toId: z.string(),
  createdAt: z.coerce.date(),
})

export type FavoriteProfile = z.infer<typeof FavoriteProfileSchema>

export default FavoriteProfileSchema;
