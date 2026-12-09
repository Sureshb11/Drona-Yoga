import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { MembershipOverview } from "@/components/billing/membership-overview";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Membership" };

export default function StudentPlansPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Membership"
        description="Your plan, its expiry date, and renewal. Renewing early adds the new period after your current one."
        actions={
          <Button asChild variant="outline">
            <Link href="/student/plans/add-ons">
              <Sparkles aria-hidden="true" />
              Add-ons
            </Link>
          </Button>
        }
      />
      <MembershipOverview />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
