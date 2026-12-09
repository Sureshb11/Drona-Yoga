import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  announcementSchema,
  appSettingsSchema,
  attendanceRecordSchema,
  batchSchema,
  classSessionSchema,
  enrollmentSchema,
  instructorProfileSchema,
  materialSchema,
  messageSchema,
  notificationSchema,
  paymentSchema,
  planSchema,
  programSchema,
  studentProfileSchema,
  subscriptionSchema,
  userSummarySchema,
} from "@repo/contracts";
import { BATCHES, ENROLLMENTS } from "./batches";
import { PLANS, PROGRAMS, SETTINGS } from "./catalog";
import { ALL_USERS, INSTRUCTOR_PROFILES, PERSONAS, STUDENTS } from "./people";
import { createTimeline } from "./timeline";

const now = new Date("2026-12-08T04:30:00.000Z");
const timeline = createTimeline(now);

function expectValid<T extends z.ZodType>(schema: T, rows: unknown[]) {
  for (const row of rows) {
    const result = schema.safeParse(row);
    if (!result.success)
      throw new Error(`${JSON.stringify(row).slice(0, 120)}…\n${z.prettifyError(result.error)}`);
  }
}

describe("development data matches the API contracts", () => {
  it("static fixtures", () => {
    expectValid(userSummarySchema, ALL_USERS);
    expectValid(studentProfileSchema, STUDENTS);
    expectValid(instructorProfileSchema, INSTRUCTOR_PROFILES);
    expectValid(programSchema, PROGRAMS);
    expectValid(planSchema, PLANS);
    expectValid(batchSchema, BATCHES);
    expectValid(enrollmentSchema, ENROLLMENTS);
    expectValid(appSettingsSchema, [SETTINGS]);
  });

  it("timeline fixtures", () => {
    expectValid(classSessionSchema, timeline.sessions);
    expectValid(attendanceRecordSchema, timeline.attendance);
    expectValid(subscriptionSchema, timeline.subscriptions);
    expectValid(paymentSchema, timeline.payments);
    expectValid(messageSchema, timeline.messages);
    expectValid(announcementSchema, timeline.announcements);
    expectValid(materialSchema, timeline.materials);
    expectValid(notificationSchema, timeline.notifications);
  });
});

describe("development data integrity", () => {
  it("has unique ids and valid references", () => {
    const ids = [
      ...ALL_USERS,
      ...BATCHES,
      ...PLANS,
      ...timeline.sessions,
      ...timeline.payments,
    ].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    const userIds = new Set(ALL_USERS.map((u) => u.id));
    const batchIds = new Set(BATCHES.map((b) => b.id));
    for (const b of BATCHES) expect(userIds.has(b.primaryInstructorId)).toBe(true);
    for (const e of ENROLLMENTS) {
      expect(userIds.has(e.studentId)).toBe(true);
      expect(batchIds.has(e.batchId)).toBe(true);
    }
    for (const m of timeline.messages) expect(userIds.has(m.authorId)).toBe(true);
    for (const b of BATCHES) expect(PROGRAMS.some((p) => p.slug === b.programSlug)).toBe(true);
  });

  it("generates past and upcoming sessions around now", () => {
    expect(timeline.sessions.some((s) => s.status === "completed")).toBe(true);
    expect(timeline.sessions.some((s) => new Date(s.startsAt) > now)).toBe(true);
    for (const s of timeline.sessions) expect(new Date(s.endsAt) > new Date(s.startsAt)).toBe(true);
  });

  it("gives the student persona an active base plan with the interactive add-on only", () => {
    const mine = timeline.subscriptions.filter(
      (s) => s.userId === PERSONAS.student.id && s.status === "active",
    );
    const codes = mine.map((s) => PLANS.find((p) => p.id === s.planId)!.code);
    expect(codes).toContain("base_quarterly");
    expect(codes).toContain("addon_interactive");
    expect(codes).not.toContain("addon_premium");
  });

  it("keeps payment totals equal to their line items", () => {
    for (const p of timeline.payments) {
      expect(p.amountPaise).toBe(p.lineItems.reduce((sum, i) => sum + i.amountPaise, 0));
    }
  });
});
