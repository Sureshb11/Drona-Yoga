export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Category for logs and tests; never contains personal data. */
  tag: "verify-email" | "reset-password" | "invite" | "welcome";
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Resend over its REST API (no SDK dependency). The API key is server-only.
 * https://resend.com/docs/api-reference/emails/send-email
 */
export function createResendEmailProvider(options: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
}): EmailProvider {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  return {
    async send(message) {
      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
          tags: [{ name: "category", value: message.tag.replace(/[^a-z0-9_-]/g, "_") }],
        }),
      });
      if (!response.ok) {
        // Status only: the response body can echo the recipient address.
        throw new Error(`Email provider rejected the message (HTTP ${response.status}).`);
      }
    },
  };
}

/**
 * Development only: prints the message (including its link) to the server console so local
 * sign-up and password reset work without an email account. Refused in production by the caller.
 */
export function createConsoleEmailProvider(
  log: (line: string) => void = console.info,
): EmailProvider {
  return {
    async send(message) {
      log(`[email:${message.tag}] to=${message.to} subject="${message.subject}"\n${message.text}`);
    },
  };
}

/** Tests: keeps messages in memory. */
export function createMemoryEmailProvider(): EmailProvider & { outbox: EmailMessage[] } {
  const outbox: EmailMessage[] = [];
  return {
    outbox,
    async send(message) {
      outbox.push(message);
    },
  };
}
