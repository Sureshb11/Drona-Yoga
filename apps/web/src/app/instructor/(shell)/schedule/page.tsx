import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/common/page-header";
import { ClassList } from "@/components/classroom/class-list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Schedule" };

export default async function InstructorSchedulePage({
  searchParams,
}: PageProps<"/instructor/schedule">) {
  const view = (await searchParams).view === "past" ? "past" : "upcoming";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Schedule"
        description="Classes for every batch you lead or assist. Weekly timetables are set on each batch's page."
      />
      <nav aria-label="Schedule views" className="flex gap-1 self-start rounded-lg bg-muted p-1">
        {(["upcoming", "past"] as const).map((key) => (
          <Link
            key={key}
            href={key === "upcoming" ? "/instructor/schedule" : "/instructor/schedule?view=past"}
            aria-current={view === key ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground",
              view === key && "bg-card text-foreground shadow-sm",
            )}
          >
            {key === "upcoming" ? "Next 2 weeks" : "Past 4 weeks"}
          </Link>
        ))}
      </nav>
      <ClassList key={view} view={view} roomHref="/instructor/classes/{id}/host" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
