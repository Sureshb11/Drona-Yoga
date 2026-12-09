import { useState } from "react";
import { View } from "react-native";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { AppText } from "./text";
import { TextField } from "./text-field";

/**
 * Confirms an audited admin action with a required reason (the server asks for 3 to 500
 * characters and records it). Shows the server's answer if the action is refused.
 */
export function ReasonSheet({
  visible,
  onClose,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (reason: string) => Promise<void>;
  testID?: string;
}) {
  const { spacing } = useAppTheme();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = reason.trim().length >= 3;

  const close = () => {
    if (busy) return;
    setReason("");
    setError(null);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={title}
      description={description}
      testID={testID}
    >
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="Why? Kept in the audit log"
        maxLength={500}
        multiline
        testID={testID ? `${testID}-reason` : undefined}
      />
      {error ? (
        <AppText tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button
          label={confirmLabel}
          variant={destructive ? "destructive" : "primary"}
          fullWidth
          disabled={!ready}
          loading={busy}
          testID={testID ? `${testID}-confirm` : undefined}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm(reason.trim());
              setReason("");
              onClose();
            } catch (e) {
              setError(describeError(e).description);
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button label="Cancel" variant="ghost" fullWidth disabled={busy} onPress={close} />
      </View>
    </Sheet>
  );
}
