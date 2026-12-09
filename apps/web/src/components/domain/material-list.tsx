import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  Image as ImageIcon,
  PlayCircle,
} from "lucide-react";
import type { Material, MaterialKind } from "@repo/contracts";
import { EmptyState } from "@/components/common/empty-state";
import { PlannedAction } from "@/components/common/planned-action";
import { formatBytes, formatDuration, formatShortDate } from "@/lib/format";

const KIND_META: Record<MaterialKind, { icon: typeof FileText; label: string }> = {
  pdf: { icon: FileText, label: "PDF" },
  video: { icon: PlayCircle, label: "Video" },
  audio: { icon: Headphones, label: "Audio" },
  image: { icon: ImageIcon, label: "Image" },
  link: { icon: ExternalLink, label: "Link" },
};

interface MaterialListProps {
  materials: Array<Material & { batch?: { name: string } }>;
  showBatch?: boolean;
  emptyDescription?: string;
}

/** Learning materials. Files are served through signed URLs once storage ships (Phase 6). */
export function MaterialList({ materials, showBatch, emptyDescription }: MaterialListProps) {
  if (materials.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No materials yet"
        description={
          emptyDescription ?? "Guides, recordings and links shared by your instructors appear here."
        }
      />
    );
  }
  return (
    <ul className="flex flex-col divide-y">
      {materials.map((m) => {
        const { icon: Icon, label } = KIND_META[m.kind];
        const meta = [
          label,
          m.durationMinutes ? formatDuration(m.durationMinutes) : null,
          m.sizeBytes ? formatBytes(m.sizeBytes) : null,
          showBatch ? m.batch?.name : null,
          `Added ${formatShortDate(m.createdAt)}`,
        ].filter(Boolean);
        return (
          <li
            key={m.id}
            className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
          >
            <div className="flex flex-1 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="font-medium">{m.title}</p>
                <p className="text-sm text-muted-foreground">{m.description}</p>
                <p className="text-xs text-muted-foreground">{meta.join(" · ")}</p>
              </div>
            </div>
            <PlannedAction
              feature="communication"
              variant="outline"
              size="sm"
              hideLock
              className="self-start sm:self-center"
            >
              {m.kind === "link" ? (
                <ExternalLink aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {m.kind === "link"
                ? "Open link"
                : m.kind === "video" || m.kind === "audio"
                  ? "Play"
                  : "Download"}
            </PlannedAction>
          </li>
        );
      })}
    </ul>
  );
}
