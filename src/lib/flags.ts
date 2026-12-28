import { z } from 'zod';

const flagsSchema = z.object({ quoteSubmission: z.boolean() });
export type Flags = z.infer<typeof flagsSchema>;

/** Used when the flags cannot be read. nginx refuses the request anyway when quotes are off. */
export const DEFAULT_FLAGS: Flags = { quoteSubmission: true };

export const parseFlags = (value: unknown): Flags => flagsSchema.catch(DEFAULT_FLAGS).parse(value);

export async function fetchFlags(): Promise<Flags> {
  const response = await fetch('/flags.json');
  if (!response.ok) throw new Error(`Flags request failed (${response.status})`);
  return parseFlags(await response.json());
}
