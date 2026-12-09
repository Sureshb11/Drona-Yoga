import { z } from "zod";

/** One push message for the Expo push service (https://docs.expo.dev/push-notifications/sending-notifications/). */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { path: string | null; notificationId: string };
  sound: "default";
  badge?: number;
  priority: "default" | "high";
  channelId: string;
}

export type PushTicket =
  { status: "ok"; id: string } | { status: "error"; message: string; details?: { error?: string } };

/** Sends push messages; returns one ticket per message, in order. */
export interface PushProvider {
  send(messages: PushMessage[]): Promise<PushTicket[]>;
}

const ticketSchema = z.union([
  z.object({ status: z.literal("ok"), id: z.string() }),
  z.object({
    status: z.literal("error"),
    message: z.string(),
    details: z.object({ error: z.string().optional() }).passthrough().optional(),
  }),
]);
const responseSchema = z.object({ data: z.array(ticketSchema) });

const ENDPOINT = "https://exp.host/--/api/v2/push/send";
/** The Expo push service accepts at most 100 messages per request. */
const CHUNK = 100;

/**
 * Expo push service over HTTPS (no SDK). `accessToken` is needed only when "enhanced push
 * security" is turned on for the Expo project; it is a server secret.
 */
export function createExpoPushProvider(options: {
  accessToken?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): PushProvider {
  const doFetch = options.fetch ?? fetch;
  return {
    async send(messages) {
      const tickets: PushTicket[] = [];
      for (let i = 0; i < messages.length; i += CHUNK) {
        const chunk = messages.slice(i, i + CHUNK);
        const response = await doFetch(ENDPOINT, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
          },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
        });
        if (!response.ok) throw new Error(`Expo push service answered ${response.status}`);
        const parsed = responseSchema.parse(await response.json());
        if (parsed.data.length !== chunk.length)
          throw new Error("Expo push: ticket count mismatch");
        tickets.push(...parsed.data);
      }
      return tickets;
    },
  };
}
