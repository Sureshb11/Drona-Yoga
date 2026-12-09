"use client";

import { useId, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { plannedReason, type PlannedFeature } from "@/lib/planned";
import { cn } from "@/lib/utils";

interface PlannedActionProps {
  feature: PlannedFeature;
  children: ReactNode;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon" | "icon-sm";
  className?: string;
  /** Hide the lock glyph (e.g. icon-only buttons that already show an icon). */
  hideLock?: boolean;
}

/**
 * A visible but disabled action for functionality whose backend is not built yet.
 * The reason is exposed to screen readers and shown on hover/focus; nothing happens on click.
 */
export function PlannedAction({
  feature,
  children,
  variant = "default",
  size = "default",
  className,
  hideLock = false,
}: PlannedActionProps) {
  const id = useId();
  const reason = plannedReason(feature);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          aria-describedby={id}
          className={cn("inline-flex cursor-not-allowed rounded-md", className)}
        >
          <Button variant={variant} size={size} disabled className="w-full">
            {!hideLock && <Lock aria-hidden="true" />}
            {children}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent id={id} className="max-w-64 text-pretty">
        {reason}
      </TooltipContent>
    </Tooltip>
  );
}
