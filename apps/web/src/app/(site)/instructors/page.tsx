import type { Metadata } from "next";
import { InstructorCard } from "@/components/domain/instructor-card";
import { PageHero, Section } from "@/components/site/section";
import { listInstructorProfiles } from "@/server/data/queries";

export const metadata: Metadata = { title: "Instructors" };

export default function InstructorsPage() {
  const instructors = listInstructorProfiles({ featuredOnly: true });
  return (
    <>
      <PageHero
        eyebrow="Instructors"
        title="Teachers who know your name"
        description="Every instructor is certified, experienced, and leads the same batches week after week, so they get to know your practice."
      />
      <Section>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {instructors.map((instructor) => (
            <InstructorCard key={instructor.id} instructor={instructor} />
          ))}
        </div>
      </Section>
    </>
  );
}
