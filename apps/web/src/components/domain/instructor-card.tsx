import Link from "next/link";
import type { InstructorProfile } from "@repo/contracts";
import { UserAvatar } from "@/components/common/user-avatar";
import { Card } from "@/components/ui/card";

export function InstructorCard({ instructor }: { instructor: InstructorProfile }) {
  return (
    <Card className="group relative gap-4 p-6 transition-shadow hover:shadow-md">
      <div className="flex items-center gap-4">
        <UserAvatar
          name={instructor.name}
          src={instructor.avatarUrl}
          className="size-16 text-base"
        />
        <div className="flex flex-col gap-0.5">
          <h3 className="font-heading text-lg font-medium">
            <Link
              href={`/instructors/${instructor.slug}`}
              className="after:absolute after:inset-0 focus-visible:outline-none"
            >
              {instructor.name}
            </Link>
          </h3>
          <p className="text-sm text-muted-foreground">{instructor.title}</p>
        </div>
      </div>
      <p className="line-clamp-3 text-sm text-muted-foreground">{instructor.bio}</p>
      <div className="mt-auto flex flex-wrap gap-1.5">
        {instructor.specialties.slice(0, 3).map((s) => (
          <span
            key={s}
            className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground"
          >
            {s}
          </span>
        ))}
        <span className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
          {instructor.yearsExperience} yrs
        </span>
      </div>
    </Card>
  );
}
