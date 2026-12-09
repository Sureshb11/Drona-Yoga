import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/common/page-header";
import { ClassList } from "@/components/classroom/class-list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Classes" };

const VIEWS = { upcoming: "Upcoming", past: "Past 4 weeks" } as const;

export default async function StudentClassesPage({ searchParams }: PageProps<"/student/classes">) {
  const view = (await searchParams).view === "past" ? "past" : "upcoming";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Classes"
        description="Live classes across the batches you're enrolled in, in each batch's time zone."
      />
      <nav aria-label="Class views" className="flex gap-1 self-start rounded-lg bg-muted p-1">
        {Object.entries(VIEWS).map(([key, label]) => (
          <Link
            key={key}
            href={key === "upcoming" ? "/student/classes" : "/student/classes?view=past"}
            aria-current={view === key ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              view === key && "bg-card text-foreground shadow-sm",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      <ClassList key={view} view={view} roomHref="/student/classes/{id}/live" />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
