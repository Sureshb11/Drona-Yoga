import { Megaphone, Pin } from "lucide-react";
import type { Announcement } from "@repo/contracts";
import { EmptyState } from "@/components/common/empty-state";
import { formatRelativeDay } from "@/lib/format";

interface AnnouncementListProps {
  announcements: Array<Announcement & { batch?: { name: string }; author?: { name: string } }>;
  now: Date;
  showBatch?: boolean;
}

export function AnnouncementList({ announcements, now, showBatch }: AnnouncementListProps) {
  if (announcements.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title="No announcements"
        description="Updates from your instructors appear here."
      />
    );
  }
  return (
    <ul className="flex flex-col divide-y">
      {announcements.map((a) => (
        <li key={a.id} className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            {a.pinned && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-primary-strong">
                <Pin aria-hidden="true" className="size-3.5" />
                Pinned
              </span>
            )}
            <p className="font-medium">{a.title}</p>
          </div>
          <p className="text-sm text-muted-foreground">{a.body}</p>
          <p className="text-xs text-muted-foreground">
            {[showBatch && a.batch?.name, a.author?.name, formatRelativeDay(a.publishedAt, now)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </li>
      ))}
    </ul>
  );
}
