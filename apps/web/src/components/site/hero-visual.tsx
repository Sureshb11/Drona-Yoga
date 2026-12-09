import { CalendarDays, Hand, MessagesSquare, Mic, Video } from "lucide-react";
import { SunriseOrnament } from "@/components/brand/ornament";
import { ModeBadge } from "@/components/common/mode-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { formatClockTime, formatWeekdays } from "@/lib/format";

interface HeroVisualProps {
  batchName: string;
  instructorName: string;
  weekdays: number[];
  startTime: string;
  participants: string[];
}

/** Illustrative product composition (a class card and classroom tile), drawn with design tokens. */
export function HeroVisual({
  batchName,
  instructorName,
  weekdays,
  startTime,
  participants,
}: HeroVisualProps) {
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-md">
      <SunriseOrnament className="absolute inset-0 size-full" />
      <div className="absolute top-[12%] left-[4%] w-[78%] rotate-[-3deg] rounded-2xl border bg-card p-4 shadow-xl">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-primary/80 to-primary">
          <div className="absolute inset-0 grid place-items-center">
            <div className="grid size-16 place-items-center rounded-full bg-primary-foreground/15 font-heading text-2xl text-primary-foreground">
              {instructorName
                .split(" ")
                .map((p) => p[0])
                .join("")}
            </div>
          </div>
          <span className="absolute top-2 left-2 rounded-full bg-destructive px-2 py-0.5 text-[0.65rem] font-semibold text-destructive-foreground">
            LIVE
          </span>
          <div className="absolute bottom-2 left-2 flex gap-1.5">
            {[Mic, Video, Hand, MessagesSquare].map((Icon, i) => (
              <span
                key={i}
                className="grid size-7 place-items-center rounded-full bg-background/90 text-foreground"
              >
                <Icon className="size-3.5" />
              </span>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-sm font-medium">{instructorName}</p>
          <div className="flex -space-x-2">
            {participants.slice(0, 4).map((name) => (
              <UserAvatar key={name} name={name} className="size-6 ring-2 ring-card" />
            ))}
          </div>
        </div>
      </div>
      <div className="absolute right-[2%] bottom-[10%] w-[62%] rotate-[2deg] rounded-2xl border bg-card p-4 shadow-xl">
        <p className="text-xs font-medium text-muted-foreground">Your next class</p>
        <p className="mt-1 font-heading text-lg leading-snug">{batchName}</p>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarDays className="size-4" />
          {formatWeekdays(weekdays)} · {formatClockTime(startTime)}
        </p>
        <div className="mt-3">
          <ModeBadge mode="interactive" />
        </div>
      </div>
    </div>
  );
}
