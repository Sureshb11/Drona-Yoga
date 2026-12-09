import type { Metadata } from "next";
import Link from "next/link";
import { Compass, HeartHandshake, Sprout } from "lucide-react";
import { SunriseOrnament } from "@/components/brand/ornament";
import { PageHero, Section } from "@/components/site/section";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";
import { listInstructorProfiles, listPrograms } from "@/server/data/queries";

export const metadata: Metadata = { title: "About us" };

const values = [
  {
    icon: Sprout,
    title: "Steady over spectacular",
    text: "We value consistent, safe practice over complex poses. Small steps, repeated with care, change how you feel.",
  },
  {
    icon: HeartHandshake,
    title: "Teaching is relationship",
    text: "Batches stay small and teachers stay consistent, so your instructor learns your body, history and goals.",
  },
  {
    icon: Compass,
    title: "Tradition, made practical",
    text: "We draw on classical Hatha, pranayama and meditation, taught in clear, modern language for everyday life.",
  },
];

export default function AboutPage() {
  const instructorCount = listInstructorProfiles({ featuredOnly: true }).length;
  const programCount = listPrograms().length;
  return (
    <>
      <PageHero
        eyebrow="About us"
        title={`${brand.name} brings the studio home`}
        description="We started with a simple idea: live yoga online should feel as personal as a good neighbourhood studio. Real teachers, small batches, and a community that notices when you show up."
      />
      <Section>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="flex flex-col gap-5 text-lg leading-relaxed">
            <h2 className="text-title">Our approach</h2>
            <p className="text-muted-foreground">
              Every class is taught live by an experienced instructor who leads the same batch week
              after week. That continuity means sequences build on each other, modifications are
              remembered, and progress is something you can feel.
            </p>
            <p className="text-muted-foreground">
              Membership keeps things simple: one plan for all regular classes, with optional
              interactive and premium classrooms for students who want closer attention, HD video or
              recordings.
            </p>
          </div>
          <div className="relative grid place-items-center">
            <SunriseOrnament className="size-80" />
          </div>
        </div>
      </Section>
      <div className="border-y bg-card/60">
        <Section eyebrow="What we believe" title="Our values">
          <div className="grid gap-6 md:grid-cols-3">
            {values.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex flex-col gap-3 rounded-2xl border bg-card p-6">
                <Icon aria-hidden="true" className="size-6 text-primary-strong" />
                <h3 className="font-heading text-xl font-medium">{title}</h3>
                <p className="text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>
      <Section>
        <dl className="grid gap-6 sm:grid-cols-3">
          {[
            { label: "Lead instructors", value: String(instructorCount) },
            { label: "Programs", value: String(programCount) },
            { label: "Classroom modes", value: "3" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border bg-card p-6">
              <dt className="text-sm text-muted-foreground">{s.label}</dt>
              <dd className="mt-1 text-4xl font-semibold">{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-12 flex flex-wrap gap-3">
          <Button asChild className="rounded-full">
            <Link href="/instructors">Meet the instructors</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/contact">Get in touch</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
