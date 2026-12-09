import type { ComponentProps } from "react";
import { ClassRow } from "@/components/domain/class-row";
import { dayKey, formatRelativeDay } from "@/lib/format";

type Row = ComponentProps<typeof ClassRow>["session"] & {
  access?: ComponentProps<typeof ClassRow>["access"];
};

/** Sessions grouped under day headings (in each session's batch time zone). */
export function SessionDayList<T extends Row>({
  sessions,
  now,
  roomHref,
  showBatch = true,
  newestFirst = false,
}: {
  sessions: T[];
  now: Date;
  roomHref?: (session: T) => string | undefined;
  showBatch?: boolean;
  newestFirst?: boolean;
}) {
  const sorted = [...sessions].sort((a, b) =>
    newestFirst ? b.startsAt.localeCompare(a.startsAt) : a.startsAt.localeCompare(b.startsAt),
  );
  const groups = new Map<string, T[]>();
  for (const s of sorted) {
    const key = dayKey(s.startsAt, s.batch.timezone);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return (
    <div className="flex flex-col gap-8">
      {[...groups.values()].map((items) => (
        <section
          key={items[0]!.id}
          aria-label={formatRelativeDay(items[0]!.startsAt, now, items[0]!.batch.timezone)}
          className="flex flex-col gap-3"
        >
          <h2 className="text-sm font-semibold text-muted-foreground">
            {formatRelativeDay(items[0]!.startsAt, now, items[0]!.batch.timezone)}
          </h2>
          {items.map((s) => (
            <ClassRow
              key={s.id}
              session={s}
              now={now}
              access={s.access}
              roomHref={roomHref?.(s)}
              showBatch={showBatch}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
