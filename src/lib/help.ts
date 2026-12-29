import { z } from 'zod';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9(][0-9\s()-]{4,19}$/;

export function isEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

export function isPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!PHONE.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isContact(value: string): boolean {
  return isEmail(value) || isPhone(value);
}

export const helpSchema = z.object({
  contact: z
    .string()
    .trim()
    .min(1, 'Enter an email address or phone number')
    .refine(isContact, 'Enter a valid email address or phone number'),
  details: z.string().trim().min(10, 'Tell us a little about the help you need'),
});

export type HelpRequest = z.infer<typeof helpSchema>;

export const HELP_FORM = 'help-center';

/** The request as Netlify Forms expects it. People cannot see "website", so only a bot fills it in. */
export function helpBody(request: HelpRequest, website: string): string {
  return new URLSearchParams({ 'form-name': HELP_FORM, ...request, website }).toString();
}
