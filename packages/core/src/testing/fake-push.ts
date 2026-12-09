import type { PushMessage, PushProvider, PushTicket } from "../notifications/push";

/** Records every push; tokens in `unregistered` answer DeviceNotRegistered like Expo does. */
export function createFakePush() {
  const sent: PushMessage[] = [];
  const unregistered = new Set<string>();
  let failNext = false;
  const provider: PushProvider = {
    async send(messages) {
      if (failNext) {
        failNext = false;
        throw new Error("Expo push service unavailable");
      }
      sent.push(...messages);
      return messages.map((m, i): PushTicket =>
        unregistered.has(m.to)
          ? {
              status: "error",
              message: `"${m.to}" is not a registered push notification recipient`,
              details: { error: "DeviceNotRegistered" },
            }
          : { status: "ok", id: `ticket-${sent.length + i}` },
      );
    },
  };
  return {
    provider,
    sent,
    unregistered,
    failNextSend: () => {
      failNext = true;
    },
  };
}
export type FakePush = ReturnType<typeof createFakePush>;
