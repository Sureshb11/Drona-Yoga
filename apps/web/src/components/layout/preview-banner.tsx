import { Eye } from "lucide-react";

/** Role pages still render development data until each feature's backend ships (roadmap). */
export function PreviewBanner() {
  return (
    <div className="border-b bg-secondary/30 px-4 py-2 text-xs sm:px-6">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Eye aria-hidden="true" className="size-3.5" />
          Sample content
        </span>
        <span className="text-muted-foreground">
          You&apos;re signed in for real. The dashboards, attendance, materials, profile, instructor
          and student lists, reports and settings pages still show development data; production
          hides them.
        </span>
      </p>
    </div>
  );
}
