import type { Metadata } from "next";
import Link from "next/link";
import { ProgramCard } from "@/components/domain/program-card";
import { PageHero, Section } from "@/components/site/section";
import { Button } from "@/components/ui/button";
import { listPrograms } from "@/server/data/queries";

export const metadata: Metadata = { title: "Yoga programs" };

export default function ProgramsPage() {
  const programs = listPrograms();
  return (
    <>
      <PageHero
        eyebrow="Yoga programs"
        title="Practices for every body and every goal"
        description="Each program runs as live batches on a weekly schedule, led by a dedicated instructor. Choose by goal, level or time of day."
      >
        <nav aria-label="Programs on this page" className="flex flex-wrap gap-2 pt-2">
          {programs.map((p) => (
            <a
              key={p.slug}
              href={`#${p.slug}`}
              className="rounded-full border bg-card/70 px-3 py-1 text-sm hover:bg-accent"
            >
              {p.name}
            </a>
          ))}
        </nav>
      </PageHero>
      <Section>
        <div className="grid gap-6 md:grid-cols-2">
          {programs.map((program) => (
            <ProgramCard key={program.slug} program={program} />
          ))}
        </div>
        <div className="mt-14 flex flex-col items-start gap-4 rounded-2xl border bg-card p-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-2xl">Not sure where to start?</h2>
            <p className="mt-1 text-muted-foreground">
              Tell us about your goals and we&apos;ll suggest a batch.
            </p>
          </div>
          <Button asChild className="rounded-full">
            <Link href="/contact">Ask an instructor</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
