import { Clock, Repeat } from "lucide-react";
import type { Program } from "@repo/contracts";
import { ModeBadge } from "@/components/common/mode-badge";
import { Card } from "@/components/ui/card";
import { formatDuration, humanize } from "@/lib/format";

export function ProgramCard({ program, compact = false }: { program: Program; compact?: boolean }) {
  return (
    <Card id={program.slug} className="scroll-mt-24 gap-4 p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground">
          {program.level === "all" ? "All levels" : humanize(program.level)}
        </span>
        <ModeBadge mode={program.mode} />
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-heading text-xl font-medium">{program.name}</h3>
        <p className="text-muted-foreground">{program.tagline}</p>
      </div>
      {!compact && (
        <>
          <p className="text-sm leading-relaxed">{program.description}</p>
          <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            {program.benefits.map((b) => (
              <li key={b} className="flex gap-2">
                <span
                  aria-hidden="true"
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                />
                {b}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t pt-4 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden="true" className="size-4" />
          {formatDuration(program.sessionMinutes)} sessions
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Repeat aria-hidden="true" className="size-4" />
          {program.sessionsPerWeek}× a week
        </span>
      </div>
    </Card>
  );
}
