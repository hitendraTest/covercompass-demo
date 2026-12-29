import { helpBody, type HelpRequest } from '@/lib/help';

/** Saves a help request in Netlify Forms. Without Netlify Forms the server answers with an error. */
export async function sendHelpRequest(request: HelpRequest, website: string): Promise<void> {
  const response = await fetch('/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: helpBody(request, website),
  });
  if (!response.ok) throw new Error(`Help request failed (${response.status})`);
}
