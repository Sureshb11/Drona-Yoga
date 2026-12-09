import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Award, CalendarDays, Clock, Languages } from "lucide-react";
import { ModeBadge } from "@/components/common/mode-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatClockTime, formatDuration, formatWeekdays, humanize } from "@/lib/format";
import {
  getInstructorProfile,
  listInstructorProfiles,
  listPublicBatchesForInstructor,
} from "@/server/data/queries";

export function generateStaticParams() {
  return listInstructorProfiles({ featuredOnly: true }).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/instructors/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const profile = getInstructorProfile(slug);
  return { title: profile ? `${profile.name}, ${profile.title}` : "Instructor" };
}

export default async function InstructorProfilePage({ params }: PageProps<"/instructors/[slug]">) {
  const { slug } = await params;
  const profile = getInstructorProfile(slug);
  if (!profile || !profile.featured) notFound();
  const batches = listPublicBatchesForInstructor(profile.userId);

  return (
    <>
      <div className="surface-tint border-b">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <Link
            href="/instructors"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            All instructors
          </Link>
          <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-center">
            <UserAvatar name={profile.name} src={profile.avatarUrl} className="size-28 text-3xl" />
            <div className="flex flex-col gap-2">
              <p className="text-eyebrow">{profile.title}</p>
              <h1 className="text-display">{profile.name}</h1>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {profile.specialties.map((s) => (
                  <span
                    key={s}
                    className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-10">
          <section aria-labelledby="about-heading" className="flex flex-col gap-3">
            <h2 id="about-heading" className="text-title">
              About {profile.name.split(" ")[0]}
            </h2>
            <p className="text-lg leading-relaxed text-muted-foreground">{profile.bio}</p>
          </section>
          <section aria-labelledby="batches-heading" className="flex flex-col gap-4">
            <h2 id="batches-heading" className="text-title">
              Current batches
            </h2>
            {batches.length === 0 ? (
              <p className="text-muted-foreground">
                No open batches right now. New batches are announced regularly.
              </p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2">
                {batches.map(({ batch, program }) => (
                  <li key={batch.id}>
                    <Card className="h-full gap-3 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-heading text-lg font-medium">{batch.name}</h3>
                        <ModeBadge mode={batch.defaultMode} />
                      </div>
                      {program && (
                        <p className="text-sm text-muted-foreground">{program.tagline}</p>
                      )}
                      <dl className="mt-auto flex flex-col gap-1.5 text-sm">
                        {batch.schedule.map((rule, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <dt className="sr-only">Schedule</dt>
                            <CalendarDays
                              aria-hidden="true"
                              className="size-4 text-muted-foreground"
                            />
                            <dd>
                              {formatWeekdays(rule.weekdays)} · {formatClockTime(rule.startTime)} ·{" "}
                              {formatDuration(rule.durationMinutes)}
                            </dd>
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <dt className="sr-only">Level</dt>
                          <Clock aria-hidden="true" className="size-4 text-muted-foreground" />
                          <dd>{humanize(batch.level)} level</dd>
                        </div>
                      </dl>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="flex flex-col gap-4">
          <Card className="gap-4 p-6">
            <dl className="flex flex-col gap-4 text-sm">
              <div className="flex gap-3">
                <Award aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-strong" />
                <div>
                  <dt className="font-medium">Certifications</dt>
                  <dd className="text-muted-foreground">{profile.certifications.join(", ")}</dd>
                </div>
              </div>
              <div className="flex gap-3">
                <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-strong" />
                <div>
                  <dt className="font-medium">Teaching experience</dt>
                  <dd className="text-muted-foreground">{profile.yearsExperience} years</dd>
                </div>
              </div>
              <div className="flex gap-3">
                <Languages
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary-strong"
                />
                <div>
                  <dt className="font-medium">Teaches in</dt>
                  <dd className="text-muted-foreground">{profile.languages.join(", ")}</dd>
                </div>
              </div>
            </dl>
          </Card>
          <Card className="gap-3 bg-accent/60 p-6">
            <h2 className="font-heading text-lg">Practise with {profile.name.split(" ")[0]}</h2>
            <p className="text-sm text-muted-foreground">
              Any membership includes access to regular batches.
            </p>
            <Button asChild className="rounded-full">
              <Link href="/membership">See membership plans</Link>
            </Button>
          </Card>
        </aside>
      </div>
    </>
  );
}
