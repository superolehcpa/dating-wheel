import { z } from 'zod';

export const UserScalarFieldEnumSchema = z.enum(['id','email','passwordHash','phonenumber','tokenVersion','loginToken','loginTokenExp','isActive','isBlocked','isRegistrationConfirmed','createdAt','updatedAt','lastLoginAt','language','originDomain','roles','isAgency','agencyTitle','isPushNotificationEnabled']);

export default UserScalarFieldEnumSchema;
