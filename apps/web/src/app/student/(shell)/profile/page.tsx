import type { Metadata } from "next";
import { KeyRound, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { PlannedAction } from "@/components/common/planned-action";
import { SectionCard } from "@/components/common/section-card";
import { UserAvatar } from "@/components/common/user-avatar";
import { ProfileForm } from "@/components/forms/profile-form";
import { formatDate } from "@/lib/format";
import { getPersona, getStudentProfile } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "My profile" };

export default function StudentProfilePage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const profile = getStudentProfile(getPersona("student").id)!;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="My profile"
        description="Your details help instructors personalise your practice."
      />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="flex flex-col gap-6">
          <SectionCard title="Account">
            <div className="flex flex-col items-center gap-3 text-center">
              <UserAvatar name={profile.name} src={profile.avatarUrl} className="size-20 text-xl" />
              <div>
                <p className="font-medium">{profile.name}</p>
                <p className="text-sm text-muted-foreground">
                  Member since {formatDate(profile.joinedAt)}
                </p>
              </div>
              <PlannedAction feature="people" variant="outline" size="sm">
                Change photo
              </PlannedAction>
            </div>
          </SectionCard>
          <SectionCard title="Security">
            <div className="flex flex-col gap-3">
              <PlannedAction feature="auth" variant="outline" className="justify-start">
                <KeyRound aria-hidden="true" />
                Change password
              </PlannedAction>
              <PlannedAction
                feature="auth"
                variant="ghost"
                className="justify-start text-destructive"
                hideLock
              >
                <Trash2 aria-hidden="true" />
                Delete account
              </PlannedAction>
            </div>
          </SectionCard>
        </div>
        <SectionCard title="Personal details">
          <ProfileForm profile={profile} />
        </SectionCard>
      </div>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
