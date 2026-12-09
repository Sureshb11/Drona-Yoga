import type { ClassroomMode } from "@repo/contracts";

/** Display names for classroom modes (the rules for each mode live on the server). */
export const MODE_LABEL: Record<ClassroomMode, string> = {
  regular: "Regular",
  interactive: "Interactive",
  premium: "Premium",
};
