/**
 * Reads emails from Mailpit (the fake mail server) through its API: http://localhost:8025/api/v1
 * The worker sends within about 2 seconds, so we ask again and again (poll) instead of sleeping.
 */
const MAILPIT = 'http://localhost:8025/api/v1';

type MessageSummary = { ID: string; Created: string; Subject: string };

async function search(to: string): Promise<MessageSummary[]> {
  const query = encodeURIComponent(`to:"${to}"`);
  const response = await fetch(`${MAILPIT}/search?query=${query}`);
  const body = (await response.json()) as { messages: MessageSummary[] | null };
  return body.messages ?? []; // newest first
}

type WaitOptions = { since?: Date; subject?: RegExp; timeoutMs?: number };

/**
 * Waits for an email to `to` that arrived after `since` (and whose subject matches `subject`, if given).
 * Pass `subject` whenever another email could arrive at the same time: the worker sends in batches,
 * so under load an OLDER email (e.g. an earlier code) can land after `since` too.
 */
export async function waitForEmail(
  to: string,
  { since = new Date(0), subject, timeoutMs = 15_000 }: WaitOptions = {},
): Promise<{ subject: string; text: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const message = (await search(to)).find((m) => new Date(m.Created) > since && (!subject || subject.test(m.Subject)));
    if (message) {
      const full = (await (await fetch(`${MAILPIT}/message/${message.ID}`)).json()) as { Subject: string; Text: string };
      return { subject: full.Subject, text: full.Text };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email to ${to} within ${timeoutMs} ms`);
}

/** Waits for the newest code email to `to` (after `since`) and returns the 6-digit code. */
export async function waitForCode(to: string, options: Omit<WaitOptions, 'subject'> = {}): Promise<string> {
  const { text } = await waitForEmail(to, { ...options, subject: /code: \d{6}/ }); // both code emails say "…code: 123456"
  const match = text.match(/\b(\d{6})\b/);
  if (!match?.[1]) throw new Error(`No 6-digit code in the email to ${to}`);
  return match[1];
}

/** How many emails Mailpit has received for `to`. */
export async function countEmailsTo(to: string): Promise<number> {
  return (await search(to)).length;
}
