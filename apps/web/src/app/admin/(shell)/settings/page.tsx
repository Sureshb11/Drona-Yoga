import type { Metadata } from "next";
import { ApiStatus } from "@/components/common/api-status";
import { PageHeader } from "@/components/common/page-header";
import { PlannedAction } from "@/components/common/planned-action";
import { SectionCard } from "@/components/common/section-card";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { serverEnv } from "@/env/server";
import { brand } from "@/lib/brand";
import { humanize } from "@/lib/format";
import { getSettings } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Application settings" };

function NumberSetting({
  id,
  label,
  value,
  suffix,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  suffix: string;
  hint: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          defaultValue={value}
          className="w-28"
          aria-describedby={`${id}-hint`}
        />
        <span className="text-sm text-muted-foreground">{suffix}</span>
      </div>
      <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
    </Field>
  );
}

function ToggleSetting({
  id,
  label,
  checked,
  hint,
}: {
  id: string;
  label: string;
  checked: boolean;
  hint: string;
}) {
  return (
    <Field orientation="horizontal" className="items-start justify-between gap-6">
      <div className="flex flex-col gap-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      </div>
      <Switch id={id} defaultChecked={checked} aria-describedby={`${id}-hint`} />
    </Field>
  );
}

export default function AdminSettingsPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const s = getSettings();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Application settings"
        description="Platform-wide rules. Editing is read-only in this preview; values shown are the development defaults."
        actions={<PlannedAction feature="admin">Save changes</PlannedAction>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <SectionCard title="Classes and attendance">
            <fieldset disabled className="disabled:opacity-90">
              <legend className="sr-only">Classes and attendance settings</legend>
              <FieldGroup className="grid gap-6 sm:grid-cols-2">
                <NumberSetting
                  id="joinWindow"
                  label="Join window"
                  value={s.joinWindowMinutes}
                  suffix="minutes"
                  hint="How early students can enter the classroom."
                />
                <NumberSetting
                  id="threshold"
                  label="Attendance threshold"
                  value={s.attendanceThresholdPercent}
                  suffix="% of class"
                  hint="Connection time needed to count as present."
                />
                <NumberSetting
                  id="maxRegular"
                  label="Regular classroom size"
                  value={s.maxParticipants.regular}
                  suffix="people"
                  hint="Maximum participants in a regular class."
                />
                <NumberSetting
                  id="maxInteractive"
                  label="Interactive classroom size"
                  value={s.maxParticipants.interactive}
                  suffix="people"
                  hint="Maximum participants with cameras on."
                />
                <NumberSetting
                  id="maxPremium"
                  label="Premium classroom size"
                  value={s.maxParticipants.premium}
                  suffix="people"
                  hint="Maximum participants in HD classes."
                />
              </FieldGroup>
              <FieldGroup className="mt-6 gap-5 border-t pt-6">
                <ToggleSetting
                  id="recording"
                  label="Record premium classes"
                  checked={s.recordingEnabled}
                  hint="Instructors can record premium classes for members with the Recordings add-on."
                />
                <ToggleSetting
                  id="joinRequests"
                  label="Students request to join batches"
                  checked={s.studentJoinRequests}
                  hint="Instructors approve new members before they join a batch."
                />
              </FieldGroup>
            </fieldset>
          </SectionCard>
          <SectionCard title="Membership and billing">
            <fieldset disabled>
              <legend className="sr-only">Membership and billing settings</legend>
              <FieldGroup className="grid gap-6 sm:grid-cols-2">
                <NumberSetting
                  id="grace"
                  label="Grace period"
                  value={s.gracePeriodDays}
                  suffix="days"
                  hint="Access continues this long after a missed renewal."
                />
                <Field>
                  <FieldLabel htmlFor="reminders">Renewal reminders</FieldLabel>
                  <Input
                    id="reminders"
                    defaultValue={s.renewalReminderDays.join(", ")}
                    aria-describedby="reminders-hint"
                  />
                  <FieldDescription id="reminders-hint">
                    Days before the end date when reminders are sent.
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="supportEmail">Support email</FieldLabel>
                  <Input
                    id="supportEmail"
                    type="email"
                    defaultValue={s.supportEmail}
                    aria-describedby="supportEmail-hint"
                  />
                  <FieldDescription id="supportEmail-hint">
                    Shown on receipts and in reminder emails.
                  </FieldDescription>
                </Field>
              </FieldGroup>
            </fieldset>
          </SectionCard>
        </div>
        <div className="flex flex-col gap-6">
          <SectionCard
            title="Branding"
            description="Set through environment variables at deploy time."
          >
            <div className="flex flex-col gap-4">
              <BrandLogo href={null} />
              <dl className="grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Primary colour</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs">
                    <span aria-hidden="true" className="size-5 rounded-full border bg-primary" />
                    {brand.primaryColor}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Secondary colour</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs">
                    <span aria-hidden="true" className="size-5 rounded-full border bg-secondary" />
                    {brand.secondaryColor}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Body font</dt>
                  <dd className="truncate">{brand.fontFamily.split(",")[0]}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Heading font</dt>
                  <dd className="truncate font-heading">
                    {brand.headingFontFamily.split(",")[0]?.replaceAll('"', "")}
                  </dd>
                </div>
              </dl>
            </div>
          </SectionCard>
          <SectionCard title="System">
            <dl className="mb-4 grid gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Environment</dt>
                <dd>{humanize(serverEnv.APP_ENV)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Version</dt>
                <dd className="font-mono text-xs">{serverEnv.APP_VERSION.slice(0, 12)}</dd>
              </div>
            </dl>
            <ApiStatus />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
