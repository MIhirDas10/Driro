import { z } from 'zod';

export const idParams = z.object({ id: z.uuid() });

const today = () => new Date().toISOString().slice(0, 10);

export const patientDetails = z.object({
  fullName: z
    .string()
    .transform((name) => name.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(2).max(100)),
  // Accepts 01XXXXXXXXX or +8801XXXXXXXXX and stores one format.
  phone: z
    .string()
    .transform((phone) => phone.replace(/[\s-]/g, '').replace(/^\+?88(?=01)/, ''))
    .pipe(z.string().regex(/^01\d{9}$/, 'Enter a valid Bangladeshi mobile number.')),
  dateOfBirth: z.iso
    .date()
    .refine((date) => date >= '1900-01-01' && date <= today(), 'Enter a valid date of birth.')
    .transform((date) => new Date(date)),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER']),
});
