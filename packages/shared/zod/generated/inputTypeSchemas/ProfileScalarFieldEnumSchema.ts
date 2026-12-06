import { z } from 'zod';

export const ProfileScalarFieldEnumSchema = z.enum(['id','publicName','country','cityName','isSocialActive','isDatingActive','isActive','isReported','isOnboarded','isCallable','hasFace','isHiddenFromResults','userId','work','languages','birthday','gender','pronouns','relationship','hasKids','prefAgeMin','prefAgeMax','prefGender','prefKids','lat','lon','createdAt','updatedAt','profileKind','isVerified','accountSource','agencyName','agencyOwnerId','isFreeAccount','revenueSharePct','earnedCredits','videoCount','bodyType','englishLevel','lookingFor','personalityType','traits','hobbies','credits']);

export default ProfileScalarFieldEnumSchema;
