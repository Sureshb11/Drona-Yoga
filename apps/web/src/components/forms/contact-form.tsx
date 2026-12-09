"use client";

import { useState, type FormEvent } from "react";
import { CONTACT_TOPICS, contactRequestSchema } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { humanize } from "@/lib/format";
import { NotConnectedNotice } from "./not-connected-notice";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

export function ContactForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [validated, setValidated] = useState(false);
  const [topic, setTopic] = useState<string>("");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const phone = String(data.get("phone") ?? "").trim();
    const result = validateForm(contactRequestSchema, {
      name: data.get("name"),
      email: data.get("email"),
      phone: phone === "" ? undefined : phone,
      topic: topic || undefined,
      message: data.get("message"),
    });
    setValidated(result.success);
    setErrors(result.success ? {} : result.errors);
    if (!result.success) focusFirstError(form, result.errors);
  }

  const err = (name: string) => ({
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <FieldGroup className="gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input id="name" name="name" autoComplete="name" {...err("name")} />
            <FieldError id="name-error">{errors.name}</FieldError>
          </Field>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" name="email" type="email" autoComplete="email" {...err("email")} />
            <FieldError id="email-error">{errors.email}</FieldError>
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="phone">
              Phone <span className="font-normal text-muted-foreground">(optional)</span>
            </FieldLabel>
            <Input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+91…"
              {...err("phone")}
            />
            <FieldError id="phone-error">{errors.phone}</FieldError>
          </Field>
          <Field data-invalid={!!errors.topic}>
            <FieldLabel htmlFor="topic">Topic</FieldLabel>
            <Select value={topic} onValueChange={setTopic} name="topic">
              <SelectTrigger id="topic" className="w-full" {...err("topic")}>
                <SelectValue placeholder="Choose a topic" />
              </SelectTrigger>
              <SelectContent>
                {CONTACT_TOPICS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {humanize(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="topic-error">{errors.topic && "Please choose a topic"}</FieldError>
          </Field>
        </div>
        <Field data-invalid={!!errors.message}>
          <FieldLabel htmlFor="message">Message</FieldLabel>
          <Textarea id="message" name="message" rows={5} {...err("message")} />
          <FieldDescription>Tell us about your practice, goals or question.</FieldDescription>
          <FieldError id="message-error">{errors.message}</FieldError>
        </Field>
      </FieldGroup>
      {validated && <NotConnectedNotice feature="email" title="Messages can't be sent yet" />}
      <Button type="submit" size="lg" className="w-full rounded-full sm:w-fit">
        Send message
      </Button>
    </form>
  );
}
