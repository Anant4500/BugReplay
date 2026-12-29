/**
 * BROKEN ON PURPOSE. This address does not exist, so the server always answers with an error. The address
 * that was typed is not sent, because this is only a demo.
 */
export async function subscribe(): Promise<boolean> {
  const response = await fetch('/api/newsletter', { method: 'POST' });
  return response.ok;
}
