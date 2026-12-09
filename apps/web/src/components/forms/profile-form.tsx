"use client";

import { useState, type FormEvent } from "react";
import {
  EXPERIENCE_LEVELS,
  updateProfileRequestSchema,
  type StudentProfile,
} from "@repo/contracts";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { humanize } from "@/lib/format";
import { NotConnectedNotice } from "./not-connected-notice";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

export function ProfileForm({ profile }: { profile: StudentProfile }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [validated, setValidated] = useState(false);
  const [level, setLevel] = useState<string>(profile.experienceLevel);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => {
      const v = String(data.get(key) ?? "").trim();
      return v === "" ? null : v;
    };
    const result = validateForm(updateProfileRequestSchema, {
      name: data.get("name"),
      phone: text("phone"),
      city: text("city"),
      experienceLevel: level,
      goals: String(data.get("goals") ?? "")
        .split(/[\n,]/)
        .map((g) => g.trim())
        .filter(Boolean),
    });
    setValidated(result.success);
    setErrors(result.success ? {} : result.errors);
    if (!result.success) focusFirstError(form, result.errors);
  }

  const err = (name: string) => ({
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : `${name}-hint`,
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <FieldGroup className="gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Full name</FieldLabel>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              defaultValue={profile.name}
              required
              {...err("name")}
            />
            <FieldError id="name-error">{errors.name}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              value={profile.email}
              readOnly
              aria-describedby="email-hint"
              className="bg-muted/50"
            />
            <FieldDescription id="email-hint">
              Changing your email needs verification and comes with sign-in.
            </FieldDescription>
          </Field>
          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="phone">Mobile number</FieldLabel>
            <Input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              defaultValue={profile.phone ?? ""}
              placeholder="+91 98765 43210"
              {...err("phone")}
            />
            <FieldDescription id="phone-hint">Include the country code. Optional.</FieldDescription>
            <FieldError id="phone-error">{errors.phone}</FieldError>
          </Field>
          <Field data-invalid={!!errors.city}>
            <FieldLabel htmlFor="city">City</FieldLabel>
            <Input
              id="city"
              name="city"
              autoComplete="address-level2"
              defaultValue={profile.city ?? ""}
              {...err("city")}
            />
            <FieldDescription id="city-hint">Optional.</FieldDescription>
            <FieldError id="city-error">{errors.city}</FieldError>
          </Field>
        </div>
        <FieldSet>
          <FieldLegend variant="label">Experience level</FieldLegend>
          <FieldDescription>Helps your instructor suggest modifications.</FieldDescription>
          <RadioGroup value={level} onValueChange={setLevel} className="grid gap-3 sm:grid-cols-3">
            {EXPERIENCE_LEVELS.map((l) => (
              <Field
                key={l}
                orientation="horizontal"
                className="rounded-lg border p-3 has-[[data-state=checked]]:border-primary"
              >
                <RadioGroupItem value={l} id={`level-${l}`} />
                <FieldLabel htmlFor={`level-${l}`} className="font-normal">
                  {humanize(l)}
                </FieldLabel>
              </Field>
            ))}
          </RadioGroup>
        </FieldSet>
        <Field data-invalid={!!errors.goals}>
          <FieldLabel htmlFor="goals">Practice goals</FieldLabel>
          <Textarea
            id="goals"
            name="goals"
            rows={3}
            defaultValue={profile.goals.join(", ")}
            {...err("goals")}
          />
          <FieldDescription id="goals-hint">Separate goals with commas, up to 8.</FieldDescription>
          <FieldError id="goals-error">{errors.goals}</FieldError>
        </Field>
      </FieldGroup>
      {validated && (
        <NotConnectedNotice feature="people" title="Profile changes aren't saved yet" />
      )}
      <div className="flex justify-end">
        <Button type="submit">Save changes</Button>
      </div>
    </form>
  );
}
