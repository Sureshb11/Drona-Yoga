import { CircleAlert, CircleCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Result message for a submitted form, announced to screen readers. */
export function FormStatus({
  tone,
  title,
  children,
}: {
  tone: "error" | "success";
  title: string;
  children?: ReactNode;
}) {
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <Alert variant={tone === "error" ? "destructive" : "default"} aria-live="polite">
      <Icon aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{title}</AlertTitle>
      {children && <AlertDescription>{children}</AlertDescription>}
    </Alert>
  );
}
