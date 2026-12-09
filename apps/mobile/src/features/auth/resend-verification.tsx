import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";

/** Sends the verification email again. The server answers the same whether or not the email exists. */
export function ResendVerification({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; title: string; description?: string } | null>(
    null,
  );
  async function resend() {
    setBusy(true);
    try {
      const ack = await api.auth.resendVerification(email);
      setResult({ ok: true, title: ack.message });
    } catch (e) {
      const d = describeError(e);
      setResult({ ok: false, title: d.title, description: d.description });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {result ? (
        <Notice
          tone={result.ok ? "success" : "danger"}
          title={result.title}
          description={result.description}
        />
      ) : null}
      <Button
        label="Send the link again"
        variant="outline"
        loading={busy}
        onPress={resend}
        testID="resend-verification"
      />
    </>
  );
}
