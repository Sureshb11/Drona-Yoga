import Link from "next/link";
import {
  ArrowRight,
  Check,
  CalendarCheck,
  HeartPulse,
  Leaf,
  MessagesSquare,
  ShieldCheck,
  Users,
} from "lucide-react";
import { MODE_META } from "@/components/common/mode-badge";
import { InstructorCard } from "@/components/domain/instructor-card";
import { PublicPlans } from "@/components/billing/public-plans";
import { ProgramCard } from "@/components/domain/program-card";
import { HeroVisual } from "@/components/site/hero-visual";
import { Section } from "@/components/site/section";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";
import { CLASSROOM_MODES } from "@repo/contracts";
import { getBatch, getUser, listInstructorProfiles, listPrograms } from "@/server/data/queries";
import { devId } from "@/server/data/fixtures/ids";

const pillars = [
  {
    icon: Users,
    title: "Small, steady batches",
    text: "Practise with the same teacher and group each week, so progress is noticed and celebrated.",
  },
  {
    icon: HeartPulse,
    title: "Teachers who see you",
    text: "Interactive classrooms let your instructor offer personal cues on alignment and breath.",
  },
  {
    icon: Leaf,
    title: "A practice that fits",
    text: "Early mornings, lunch breaks or evenings: choose batches that suit your day and level.",
  },
];

const steps = [
  {
    icon: ShieldCheck,
    title: "Choose a membership",
    text: "Pick a monthly, quarterly, half-yearly or annual plan. Add interactive or premium classrooms any time.",
  },
  {
    icon: CalendarCheck,
    title: "Join your batches",
    text: "Enroll in one or more batches. Your schedule, reminders and materials are in one place.",
  },
  {
    icon: MessagesSquare,
    title: "Practise live, together",
    text: "Join from any device, ask questions in class, and stay connected in your batch group.",
  },
];

export default function HomePage() {
  const programs = listPrograms().slice(0, 3);
  const instructors = listInstructorProfiles({ featuredOnly: true }).slice(0, 4);
  const heroBatch = getBatch(devId("bat", 2))!;

  return (
    <>
      <section className="surface-tint overflow-hidden border-b">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col gap-6">
            <p className="text-eyebrow">Live online yoga</p>
            <h1 className="text-display">Find your steady breath, wherever you are</h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              {brand.tagline ??
                "Live classes with experienced teachers, in small batches that feel like a studio. Build a practice that lasts, from your own mat."}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="rounded-full">
                <Link href="/membership">
                  Explore membership
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full bg-card/60">
                <Link href="/programs">View programs</Link>
              </Button>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-2 text-sm text-muted-foreground">
              {["Beginner-friendly", "Classes from 30 minutes", "Join from phone or laptop"].map(
                (item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check aria-hidden="true" className="size-4 text-primary-strong" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>
          <HeroVisual
            batchName={heroBatch.name}
            instructorName={getUser(heroBatch.primaryInstructorId)?.name ?? ""}
            weekdays={heroBatch.schedule[0]!.weekdays}
            startTime={heroBatch.schedule[0]!.startTime}
            participants={["Ananya Rao", "Rahul Verma", "Karan Malhotra", "Nikhil Reddy"]}
          />
        </div>
      </section>

      <Section eyebrow="Why practise with us" title="A studio feeling, online" align="center">
        <div className="grid gap-6 md:grid-cols-3">
          {pillars.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="flex flex-col items-center gap-3 rounded-2xl p-6 text-center"
            >
              <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="font-heading text-xl font-medium">{title}</h3>
              <p className="text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </Section>

      <div className="border-y bg-card/60">
        <Section
          eyebrow="Programs"
          title="Practices for every season of life"
          description="From foundations to strength, prenatal care to breathwork. Each program runs in live batches with a dedicated instructor."
        >
          <div className="grid gap-6 md:grid-cols-3">
            {programs.map((program) => (
              <ProgramCard key={program.slug} program={program} compact />
            ))}
          </div>
          <div className="mt-10">
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/programs">
                See all programs
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </Section>
      </div>

      <Section eyebrow="How it works" title="Three steps to your first class">
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="relative flex flex-col gap-3 rounded-2xl border bg-card p-6">
              <span className="font-heading text-5xl text-secondary">{i + 1}</span>
              <Icon aria-hidden="true" className="size-5 text-primary-strong" />
              <h3 className="font-heading text-xl font-medium">{title}</h3>
              <p className="text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <div className="surface-tint border-y">
        <Section
          eyebrow="Classrooms"
          title="Three ways to be in the room"
          description="Every membership includes regular classes. Add interactive or premium classrooms when you want more personal attention."
        >
          <div className="grid gap-6 md:grid-cols-3">
            {CLASSROOM_MODES.map((mode) => {
              const { icon: Icon, label, summary } = MODE_META[mode];
              return (
                <div key={mode} className="flex flex-col gap-3 rounded-2xl border bg-card p-6">
                  <Icon aria-hidden="true" className="size-6 text-primary-strong" />
                  <h3 className="font-heading text-xl font-medium">{label} classroom</h3>
                  <p className="text-muted-foreground">{summary}</p>
                  <p className="mt-auto text-sm font-medium">
                    {mode === "regular"
                      ? "Included with every membership"
                      : "Available as an add-on"}
                  </p>
                </div>
              );
            })}
          </div>
        </Section>
      </div>

      <Section
        eyebrow="Instructors"
        title="Learn from teachers who care"
        description="Certified, experienced and attentive. Meet the people who will guide your practice."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {instructors.map((instructor) => (
            <InstructorCard key={instructor.id} instructor={instructor} />
          ))}
        </div>
      </Section>

      <div className="border-t bg-card/60">
        <Section
          eyebrow="Membership"
          title="Simple, transparent plans"
          description="One membership for all regular classes. Longer plans cost less per month."
          align="center"
        >
          <PublicPlans show="plans" />
          <div className="mt-10 flex justify-center">
            <Button asChild size="lg" className="rounded-full">
              <Link href="/membership">
                Compare plans and add-ons
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </Section>
      </div>

      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12">
          <h2 className="mx-auto max-w-2xl font-heading text-3xl sm:text-4xl">
            Your mat is waiting
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-primary-foreground/80">
            Create an account, choose a plan and join your first live class this week.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" variant="secondary" className="rounded-full">
              <Link href="/register">Start your practice</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="ghost"
              className="rounded-full text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <Link href="/contact">Talk to us</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
