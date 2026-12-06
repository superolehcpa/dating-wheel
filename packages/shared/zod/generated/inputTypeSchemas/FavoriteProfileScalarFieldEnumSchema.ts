import { z } from 'zod';

export const FavoriteProfileScalarFieldEnumSchema = z.enum(['id','fromId','toId','createdAt']);

export default FavoriteProfileScalarFieldEnumSchema;
