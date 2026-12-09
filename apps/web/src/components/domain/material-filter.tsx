import Link from "next/link";
import { MATERIAL_KINDS } from "@repo/contracts";
import { cn } from "@/lib/utils";

const LABELS: Record<(typeof MATERIAL_KINDS)[number], string> = {
  pdf: "PDFs",
  video: "Videos",
  audio: "Audio",
  image: "Images",
  link: "Links",
};

/** Link-based material type filter (works without JavaScript). */
export function MaterialFilter({
  basePath,
  active,
  counts,
}: {
  basePath: string;
  active: string | null;
  counts: Record<string, number>;
}) {
  const options = [
    { key: null, label: "All" },
    ...MATERIAL_KINDS.filter((k) => counts[k]).map((k) => ({ key: k, label: LABELS[k] })),
  ];
  return (
    <nav aria-label="Filter by type" className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Link
          key={o.key ?? "all"}
          href={o.key ? `${basePath}?kind=${o.key}` : basePath}
          aria-current={active === o.key ? "page" : undefined}
          className={cn(
            "rounded-full border px-3 py-1 text-sm transition-colors hover:bg-muted",
            active === o.key &&
              "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
          )}
        >
          {o.label}
          <span className="ml-1.5 opacity-70">
            {o.key ? counts[o.key] : Object.values(counts).reduce((a, b) => a + b, 0)}
          </span>
        </Link>
      ))}
    </nav>
  );
}

export function parseKind(value: string | string[] | undefined) {
  return typeof value === "string" && (MATERIAL_KINDS as readonly string[]).includes(value)
    ? value
    : null;
}
