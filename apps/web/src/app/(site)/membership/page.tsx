import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { CLASSROOM_MODES, type ClassroomPermissions } from "@repo/contracts";
import { modePermissions } from "@repo/core";
import { MODE_META } from "@/components/common/mode-badge";
import { PublicPlans } from "@/components/billing/public-plans";
import { PageHero, Section } from "@/components/site/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: "Membership plans" };

type Row = { label: string; value: (p: ClassroomPermissions) => string | boolean };

const rows: Row[] = [
  { label: "Watch live classes", value: () => true },
  { label: "Chat with the class", value: (p) => p.canChat },
  { label: "Turn on your camera", value: (p) => p.canPublishCamera },
  { label: "Speak with the teacher", value: (p) => p.canPublishMicrophone },
  { label: "Gallery view", value: (p) => p.layouts.includes("gallery") },
  {
    label: "Share your screen",
    value: (p) => (p.mode === "premium" ? "When the teacher allows" : false),
  },
  { label: "Video quality", value: (p) => (p.maxVideoQuality === "1080p" ? "Full HD" : "HD") },
];

const faqs = [
  {
    q: "Can I change plans later?",
    a: "Yes. Choose any plan when you renew: renewing early adds the new period after your current one. Add-ons can be added at any time and end with your membership.",
  },
  {
    q: "What happens if I miss a class?",
    a: "Your spot in the batch stays yours. Members with the Recordings add-on can watch the class later.",
  },
  {
    q: "Do I need special equipment?",
    a: "A yoga mat and a device with a camera are enough. A blanket, a cushion and two blocks help in some classes.",
  },
  {
    q: "How do payments work?",
    a: "Plans are paid once for the full period in Indian rupees. You'll receive a receipt for every payment.",
  },
];

export default function MembershipPage() {
  return (
    <>
      <PageHero
        eyebrow="Membership"
        title="One membership, every regular class"
        description="Choose how long you'd like to commit. Every plan includes all regular batches you enroll in. Longer plans cost less per month."
      />
      <Section>
        <PublicPlans show="plans" withActions />
        <p className="mt-6 text-sm text-muted-foreground">
          Prices include applicable taxes. Pay once for the whole period by UPI, card, net banking
          or wallet, through Razorpay.
        </p>
      </Section>

      <div className="border-y bg-card/60">
        <Section
          eyebrow="Add-ons"
          title="Go deeper when you're ready"
          description="Add-ons attach to an active membership and end with it. Prices shown are per month; the server pro-rates them to your plan."
        >
          <PublicPlans show="addons" />
        </Section>
      </div>

      <Section eyebrow="Compare" title="What each classroom includes">
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <Table>
            <caption className="sr-only">
              Features available to students in each classroom mode
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead className="w-1/3">Feature</TableHead>
                {CLASSROOM_MODES.map((mode) => (
                  <TableHead key={mode} scope="col">
                    {MODE_META[mode].label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label}>
                  <TableHead scope="row" className="font-normal text-foreground">
                    {row.label}
                  </TableHead>
                  {CLASSROOM_MODES.map((mode) => {
                    const value = row.value(modePermissions(mode, "student"));
                    return (
                      <TableCell key={mode}>
                        {value === true ? (
                          <>
                            <Check aria-hidden="true" className="size-4 text-primary-strong" />
                            <span className="sr-only">Included</span>
                          </>
                        ) : value === false ? (
                          <>
                            <Minus aria-hidden="true" className="size-4 text-muted-foreground" />
                            <span className="sr-only">Not included</span>
                          </>
                        ) : (
                          value
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>

      <div className="surface-tint border-t">
        <Section eyebrow="Questions" title="Frequently asked">
          <dl className="grid gap-6 md:grid-cols-2">
            {faqs.map((f) => (
              <div key={f.q} className="rounded-2xl border bg-card p-6">
                <dt className="font-heading text-lg font-medium">{f.q}</dt>
                <dd className="mt-2 text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>
    </>
  );
}
