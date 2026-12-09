import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { plannedReason, type PlannedFeature } from "@/lib/planned";

/** Honest outcome for a valid form whose backend isn't built: nothing is sent or saved. */
export function NotConnectedNotice({ feature, title }: { feature: PlannedFeature; title: string }) {
  return (
    <Alert role="status" className="border-info/30 bg-info/5">
      <Info aria-hidden="true" className="text-info" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{plannedReason(feature)} Nothing was sent or saved.</AlertDescription>
    </Alert>
  );
}
