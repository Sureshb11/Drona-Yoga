import type { Metadata } from "next";
import { Clock, Mail, MessageCircleQuestion } from "lucide-react";
import { ContactForm } from "@/components/forms/contact-form";
import { PageHero } from "@/components/site/section";
import { Card } from "@/components/ui/card";
import { brand } from "@/lib/brand";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="We'd love to hear from you"
        description="Questions about batches, membership or your practice? Send us a note and our team will reply within one working day."
      />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_22rem]">
        <Card className="p-6 sm:p-8">
          <ContactForm />
        </Card>
        <aside className="flex flex-col gap-4">
          {brand.supportEmail && (
            <Card className="flex-row gap-4 p-6">
              <Mail aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-strong" />
              <div>
                <h2 className="font-medium">Email</h2>
                <a
                  href={`mailto:${brand.supportEmail}`}
                  className="text-sm text-primary-strong underline-offset-4 hover:underline"
                >
                  {brand.supportEmail}
                </a>
              </div>
            </Card>
          )}
          <Card className="flex-row gap-4 p-6">
            <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-strong" />
            <div>
              <h2 className="font-medium">Support hours</h2>
              <p className="text-sm text-muted-foreground">
                Monday to Saturday, 8:00 am to 7:00 pm IST
              </p>
            </div>
          </Card>
          <Card className="flex-row gap-4 p-6">
            <MessageCircleQuestion
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-primary-strong"
            />
            <div>
              <h2 className="font-medium">Choosing a batch?</h2>
              <p className="text-sm text-muted-foreground">
                Choose &ldquo;Programs&rdquo; as the topic and tell us your experience and preferred
                times.
              </p>
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
