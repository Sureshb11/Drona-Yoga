import { Radio, Sparkles, Users } from "lucide-react";
import type { ClassroomMode } from "@repo/contracts";
import { cn } from "@/lib/utils";

export const MODE_META: Record<
  ClassroomMode,
  { label: string; icon: typeof Radio; summary: string }
> = {
  regular: {
    label: "Regular",
    icon: Radio,
    summary: "Instructor-led broadcast with class chat.",
  },
  interactive: {
    label: "Interactive",
    icon: Users,
    summary: "Cameras on both sides, raise hand and personal cues.",
  },
  premium: {
    label: "Premium",
    icon: Sparkles,
    summary: "HD video, screen sharing and recordings.",
  },
};

export function ModeBadge({ mode, className }: { mode: ClassroomMode; className?: string }) {
  const { label, icon: Icon } = MODE_META[mode];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        mode === "premium" && "border-secondary bg-secondary/25",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </span>
  );
}
