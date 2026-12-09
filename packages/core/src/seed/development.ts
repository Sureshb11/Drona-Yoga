import type { UserRole } from "@repo/contracts";
import {
  accounts,
  announcements,
  assertNotProduction,
  attendanceRecords,
  auditLogs,
  batchMembers,
  batchMessages,
  batches,
  classSchedules,
  classSessions,
  instructors,
  learningMaterials,
  notifications,
  paymentEvents,
  payments,
  profiles,
  studentSubscriptions,
  students,
  subscriptionAddons,
  subscriptionPlans,
  subscriptions,
  users,
  type Database,
  type Transaction,
} from "@repo/db";
import { hashPassword } from "better-auth/crypto";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { addMonths, formatMonths, formatReceiptNumber } from "../billing/pricing";
import type { StoredLine } from "../billing/shared";

/**
 * Development seed. Creates realistic data for all three roles. It never deletes or updates
 * existing rows: when the seed admin already exists it does nothing. Callers must check the
 * environment first (assertNotProduction).
 */
export const SEED_EMAIL_DOMAIN = "drona-yoga.test";
/** Shared development password for seeded accounts. Local and preview databases only. */
export const SEED_PASSWORD = "DronaYoga-dev-2026";

export const SEED_ACCOUNTS: { name: string; local: string; role: UserRole }[] = [
  { name: "Priya Admin", local: "admin", role: "super_admin" },
  { name: "Meera Iyer", local: "meera.iyer", role: "instructor" },
  { name: "Arjun Menon", local: "arjun.menon", role: "instructor" },
  { name: "Ananya Rao", local: "ananya.rao", role: "student" },
  { name: "Rahul Verma", local: "rahul.verma", role: "student" },
  { name: "Kavya Nair", local: "kavya.nair", role: "student" },
  { name: "Vikram Shah", local: "vikram.shah", role: "student" },
  { name: "Sneha Patil", local: "sneha.patil", role: "student" },
  { name: "Imran Khan", local: "imran.khan", role: "student" },
];

export const seedEmail = (local: string) => `${local}@${SEED_EMAIL_DOMAIN}`;

const IST_OFFSET_MINUTES = 330;
const DAY = 24 * 60 * 60 * 1000;

/** A UTC instant for a wall-clock time in Asia/Kolkata (no DST). */
function istInstant(dayUtcMidnight: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(dayUtcMidnight.getTime() + (h * 60 + m - IST_OFFSET_MINUTES) * 60_000);
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export interface SeedResult {
  created: boolean;
  accounts: { email: string; role: UserRole }[];
}

export async function seedDevelopmentData(
  db: Database,
  options: { password?: string; now?: Date } = {},
): Promise<SeedResult> {
  assertNotProduction("Seeding development data");
  const now = options.now ?? new Date();
  const list = SEED_ACCOUNTS.map((a) => ({ email: seedEmail(a.local), role: a.role }));
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seedEmail("admin")));
  if (existing) return { created: false, accounts: list };

  const passwordHash = await hashPassword(options.password ?? SEED_PASSWORD);

  await db.transaction(async (tx) => {
    const ids = await createPeople(tx, passwordHash);
    const catalog = await createCatalog(tx);
    const batchIds = await createBatches(tx, ids, now);
    await createBilling(tx, ids, catalog, now);
    await createCommunication(tx, ids, batchIds, now);
    await tx.insert(auditLogs).values({
      actorId: ids.admin,
      action: "seed.applied",
      entityType: "system",
      after: { accounts: list.length, batches: batchIds.length },
    });
  });
  return { created: true, accounts: list };
}

type People = { admin: string; instructors: string[]; students: string[] };

async function createPeople(tx: Transaction, passwordHash: string): Promise<People> {
  const people: People = { admin: "", instructors: [], students: [] };
  for (const account of SEED_ACCOUNTS) {
    const [user] = await tx
      .insert(users)
      .values({
        name: account.name,
        email: seedEmail(account.local),
        emailVerified: true,
        role: account.role,
      })
      .returning({ id: users.id });
    const id = user!.id;
    await tx
      .insert(accounts)
      .values({ userId: id, accountId: id, providerId: "credential", password: passwordHash });
    await tx.insert(profiles).values({ userId: id, city: "Bengaluru", timeZone: "Asia/Kolkata" });
    if (account.role === "super_admin") people.admin = id;
    if (account.role === "instructor") people.instructors.push(id);
    if (account.role === "student") people.students.push(id);
  }
  await tx.insert(instructors).values([
    {
      userId: people.instructors[0]!,
      slug: "meera-iyer",
      title: "Senior Hatha teacher",
      specialties: ["Hatha", "Pranayama", "Beginners"],
      certifications: ["RYT-500"],
      languages: ["English", "Tamil"],
      yearsExperience: 12,
      isPublic: true,
      featured: true,
    },
    {
      userId: people.instructors[1]!,
      slug: "arjun-menon",
      title: "Vinyasa and strength teacher",
      specialties: ["Vinyasa", "Core strength"],
      certifications: ["RYT-200"],
      languages: ["English", "Malayalam", "Hindi"],
      yearsExperience: 7,
      isPublic: true,
    },
  ]);
  await tx.insert(students).values(
    people.students.map((userId, i) => ({
      userId,
      experienceLevel: (
        ["beginner", "intermediate", "beginner", "advanced", "beginner", "intermediate"] as const
      )[i]!,
      goals: [
        ["flexibility"],
        ["strength", "stress relief"],
        ["back care"],
        ["advanced asanas"],
        ["better sleep"],
        ["mobility"],
      ][i]!,
    })),
  );
  return people;
}

async function createCatalog(tx: Transaction) {
  const plans = await tx
    .insert(subscriptionPlans)
    .values([
      {
        code: "monthly",
        name: "Monthly",
        description: "Live group classes in your batch, renewed month by month.",
        durationMonths: 1,
        pricePaise: 149_900,
        entitlements: ["live.base"],
        features: ["All live classes in your batch", "Batch group chat", "Learning materials"],
        sortOrder: 1,
      },
      {
        code: "quarterly",
        name: "Quarterly",
        description: "Three months of live classes at a lower monthly price.",
        durationMonths: 3,
        pricePaise: 399_900,
        entitlements: ["live.base"],
        features: ["Everything in Monthly", "Save 11%"],
        highlighted: true,
        sortOrder: 2,
      },
      {
        code: "half_yearly",
        name: "Half-yearly",
        description: "Six months of steady practice.",
        durationMonths: 6,
        pricePaise: 749_900,
        entitlements: ["live.base", "recordings.access"],
        features: ["Everything in Quarterly", "Class recordings", "Save 17%"],
        sortOrder: 3,
      },
      {
        code: "annual",
        name: "Annual",
        description: "A full year of live classes for a committed practice.",
        durationMonths: 12,
        pricePaise: 1_399_900,
        entitlements: ["live.base", "recordings.access"],
        features: ["Everything in Half-yearly", "Save 22%"],
        sortOrder: 4,
      },
    ])
    .returning({
      id: subscriptionPlans.id,
      code: subscriptionPlans.code,
      name: subscriptionPlans.name,
      price: subscriptionPlans.pricePaise,
      months: subscriptionPlans.durationMonths,
    });
  const addons = await tx
    .insert(subscriptionAddons)
    .values([
      {
        code: "interactive",
        name: "Interactive",
        description: "Turn on your camera and mic, ask questions and get corrections.",
        entitlement: "classroom.interactive",
        monthlyPricePaise: 49_900,
        sortOrder: 1,
      },
      {
        code: "premium",
        name: "Premium",
        description: "Small premium sessions with personal attention and HD video.",
        entitlement: "classroom.premium",
        monthlyPricePaise: 99_900,
        sortOrder: 2,
      },
      {
        code: "recordings",
        name: "Recorded Class Access",
        description: "Watch recordings of your batch's classes whenever it suits you.",
        entitlement: "recordings.access",
        monthlyPricePaise: 29_900,
        sortOrder: 3,
      },
      {
        code: "coaching",
        name: "Additional Coaching",
        description: "Extra one-to-one guidance from your instructor each month.",
        entitlement: "coaching.additional",
        monthlyPricePaise: 149_900,
        sortOrder: 4,
      },
    ])
    .returning({
      id: subscriptionAddons.id,
      code: subscriptionAddons.code,
      name: subscriptionAddons.name,
      price: subscriptionAddons.monthlyPricePaise,
    });
  return { plans, addons };
}

async function createBatches(tx: Transaction, people: People, now: Date): Promise<string[]> {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startsOn = new Date(today.getTime() - 30 * DAY).toISOString().slice(0, 10);
  const definitions = [
    {
      name: "Morning Hatha Flow",
      slug: "morning-hatha-flow",
      description: "A gentle, steady start to the day for new and returning students.",
      level: "beginner" as const,
      capacity: 20,
      mode: "regular" as const,
      instructor: people.instructors[0]!,
      students: people.students.slice(0, 4),
      weekdays: [1, 3, 5],
      startTime: "06:30",
      minutes: 60,
    },
    {
      name: "Evening Vinyasa",
      slug: "evening-vinyasa",
      description: "Flowing sequences that build strength and focus after work.",
      level: "intermediate" as const,
      capacity: 15,
      mode: "interactive" as const,
      instructor: people.instructors[1]!,
      students: people.students.slice(2),
      weekdays: [2, 4],
      startTime: "18:30",
      minutes: 75,
    },
  ];
  const batchIds: string[] = [];
  for (const def of definitions) {
    const [batch] = await tx
      .insert(batches)
      .values({
        name: def.name,
        slug: def.slug,
        description: def.description,
        level: def.level,
        capacity: def.capacity,
        defaultMode: def.mode,
        status: "active",
        startsOn,
        createdBy: people.admin,
      })
      .returning({ id: batches.id });
    const batchId = batch!.id;
    batchIds.push(batchId);
    await tx.insert(batchMembers).values([
      {
        batchId,
        userId: def.instructor,
        memberRole: "primary_instructor",
        addedBy: people.admin,
        joinedAt: now,
      },
      ...def.students.map((userId) => ({
        batchId,
        userId,
        memberRole: "student" as const,
        addedBy: people.admin,
        joinedAt: now,
      })),
    ]);
    const [schedule] = await tx
      .insert(classSchedules)
      .values({
        batchId,
        weekdays: def.weekdays,
        startTime: `${def.startTime}:00`,
        durationMinutes: def.minutes,
        mode: def.mode,
        validFrom: startsOn,
      })
      .returning({ id: classSchedules.id });

    // Sessions from 7 days ago to 14 days ahead.
    for (let offset = -7; offset <= 14; offset++) {
      const day = new Date(today.getTime() + offset * DAY);
      if (!def.weekdays.includes(day.getUTCDay())) continue;
      const startsAt = istInstant(day, def.startTime);
      const endsAt = new Date(startsAt.getTime() + def.minutes * 60_000);
      const past = endsAt < now;
      const [session] = await tx
        .insert(classSessions)
        .values({
          batchId,
          scheduleId: schedule!.id,
          instructorId: def.instructor,
          title: def.name,
          startsAt,
          endsAt,
          mode: def.mode,
          status: past ? "completed" : "scheduled",
          startedAt: past ? startsAt : null,
          endedAt: past ? endsAt : null,
        })
        .returning({ id: classSessions.id });
      if (past) {
        await tx.insert(attendanceRecords).values(
          def.students.map((studentId, i) => {
            const status = (["present", "present", "partial", "absent"] as const)[
              (i + offset + 8) % 4
            ]!;
            const seconds =
              status === "present"
                ? def.minutes * 60 - 120
                : status === "partial"
                  ? (def.minutes * 60) / 2
                  : 0;
            return {
              classSessionId: session!.id,
              studentId,
              status,
              connectedSeconds: seconds,
              joinedAt: status === "absent" ? null : startsAt,
              leftAt: status === "absent" ? null : new Date(startsAt.getTime() + seconds * 1000),
            };
          }),
        );
      }
    }
  }
  return batchIds;
}

async function createBilling(
  tx: Transaction,
  people: People,
  catalog: Awaited<ReturnType<typeof createCatalog>>,
  now: Date,
) {
  const plan = (code: string) => catalog.plans.find((p) => p.code === code)!;
  const addon = (code: string) => catalog.addons.find((a) => a.code === code)!;
  const purchases: { student: string; plan: string; addon?: string; startedDaysAgo: number }[] = [
    { student: people.students[0]!, plan: "quarterly", startedDaysAgo: 20 },
    { student: people.students[1]!, plan: "monthly", addon: "interactive", startedDaysAgo: 10 },
    { student: people.students[2]!, plan: "half_yearly", addon: "premium", startedDaysAgo: 40 },
    { student: people.students[3]!, plan: "monthly", startedDaysAgo: 45 },
    { student: people.students[4]!, plan: "quarterly", addon: "interactive", startedDaysAgo: 5 },
  ];
  let receipt = 0;
  for (const p of purchases) {
    const base = plan(p.plan);
    const startsAt = new Date(now.getTime() - p.startedDaysAgo * DAY);
    const endsAt = addMonths(startsAt, base.months);
    const expired = endsAt < now;
    const extra = p.addon ? addon(p.addon) : null;
    const addonPrice = extra ? extra.price * base.months : 0;
    const total = base.price + addonPrice;
    const status = expired ? "expired" : "active";

    const [sub] = await tx
      .insert(subscriptions)
      .values({ studentId: p.student, source: "purchase", status, totalPaise: total })
      .returning({ id: subscriptions.id });
    const [item] = await tx
      .insert(studentSubscriptions)
      .values({
        subscriptionId: sub!.id,
        studentId: p.student,
        kind: "plan",
        planId: base.id,
        status,
        startsAt,
        endsAt,
        unitPricePaise: base.price,
      })
      .returning({ id: studentSubscriptions.id });
    const period = { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
    const lines: StoredLine[] = [
      {
        kind: "plan",
        refId: base.id,
        code: base.code,
        name: base.name,
        amountPaise: base.price,
        detail: formatMonths(base.months),
        itemId: item!.id,
        months: base.months,
        ...period,
      },
    ];
    if (extra) {
      const [addonItem] = await tx
        .insert(studentSubscriptions)
        .values({
          subscriptionId: sub!.id,
          studentId: p.student,
          kind: "addon",
          addonId: extra.id,
          parentItemId: item!.id,
          status,
          startsAt,
          endsAt,
          unitPricePaise: addonPrice,
        })
        .returning({ id: studentSubscriptions.id });
      lines.push({
        kind: "addon",
        refId: extra.id,
        code: extra.code,
        name: extra.name,
        amountPaise: addonPrice,
        detail: `${formatMonths(base.months)} with ${base.name}`,
        itemId: addonItem!.id,
        months: null,
        ...period,
      });
    }
    receipt++;
    // Same numbering as live checkouts, so seeded and real receipts never collide.
    const sequence = (await tx.execute(
      sql`select nextval('payment_receipt_seq')::int as n`,
    )) as unknown as { rows: { n: number }[] };
    const orderId = `order_dev_${String(receipt).padStart(6, "0")}`;
    const paymentId = `pay_dev_${String(receipt).padStart(6, "0")}`;
    const [payment] = await tx
      .insert(payments)
      .values({
        studentId: p.student,
        subscriptionId: sub!.id,
        receiptNumber: formatReceiptNumber(startsAt.getUTCFullYear(), Number(sequence.rows[0]!.n)),
        providerOrderId: orderId,
        providerPaymentId: paymentId,
        amountPaise: total,
        status: "captured",
        method: (["upi", "card", "upi", "netbanking", "upi"] as const)[receipt - 1]!,
        lineItems: lines,
        capturedAt: startsAt,
        createdAt: startsAt,
      })
      .returning({ id: payments.id });
    const payload = {
      event: "payment.captured",
      payload: {
        payment: { entity: { id: paymentId, order_id: orderId, amount: total, currency: "INR" } },
      },
    };
    await tx.insert(paymentEvents).values({
      eventId: `evt_dev_${String(receipt).padStart(6, "0")}`,
      eventType: "payment.captured",
      paymentId: payment!.id,
      payloadSha256: sha256(JSON.stringify(payload)),
      payload,
      status: "processed",
      receivedAt: startsAt,
      processedAt: startsAt,
    });
  }
}

async function createCommunication(tx: Transaction, people: People, batchIds: string[], now: Date) {
  const [morning, evening] = batchIds as [string, string];
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
  const [welcome] = await tx
    .insert(batchMessages)
    .values({
      batchId: morning,
      authorId: people.instructors[0]!,
      body: "Welcome to Morning Hatha Flow! Keep a mat, a cushion and water ready.",
      createdAt: at(4000),
    })
    .returning({ id: batchMessages.id });
  await tx.insert(batchMessages).values([
    {
      batchId: morning,
      authorId: people.students[0]!,
      body: "Thank you! Is a folded blanket fine instead of a cushion?",
      replyToId: welcome!.id,
      createdAt: at(3900),
    },
    {
      batchId: morning,
      authorId: people.instructors[0]!,
      body: "Yes, a firm folded blanket works well.",
      replyToId: welcome!.id,
      createdAt: at(3850),
    },
    {
      batchId: evening,
      authorId: people.instructors[1]!,
      body: "Tomorrow we work on core strength. Eat light two hours before class.",
      createdAt: at(1500),
    },
    {
      batchId: evening,
      authorId: people.students[3]!,
      body: "Looking forward to it!",
      createdAt: at(1400),
    },
  ]);
  await tx.insert(announcements).values([
    {
      batchId: null,
      authorId: people.admin,
      title: "Welcome to Drona Yoga",
      body: "Classes, batches and your membership now live in one place.",
      pinned: true,
      publishedAt: at(10000),
    },
    {
      batchId: morning,
      authorId: people.instructors[0]!,
      title: "Friday class moves to 7:00",
      body: "This Friday only, class starts at 7:00 instead of 6:30.",
      publishedAt: at(2000),
    },
    {
      batchId: evening,
      authorId: people.instructors[1]!,
      title: "New sequence this month",
      body: "We start a four-week strength sequence on Tuesday.",
      publishedAt: at(3000),
    },
  ]);
  await tx.insert(learningMaterials).values([
    {
      batchId: morning,
      title: "Sun salutation guide",
      description: "Step-by-step breakdown with breath cues.",
      kind: "link",
      url: "https://example.com/sun-salutation",
      createdBy: people.instructors[0]!,
    },
    {
      batchId: morning,
      title: "Breathing basics (audio)",
      description: "Ten-minute guided pranayama.",
      kind: "link",
      url: "https://example.com/pranayama",
      createdBy: people.instructors[0]!,
    },
    {
      batchId: evening,
      title: "Core strength sequence",
      description: "The sequence we follow this month.",
      kind: "link",
      url: "https://example.com/core-sequence",
      createdBy: people.instructors[1]!,
    },
  ]);
  await tx.insert(notifications).values(
    people.students.flatMap((userId, i) => [
      {
        userId,
        category: "class" as const,
        title: "Class reminder",
        body: "Your next class starts in 1 hour.",
        data: { kind: "reminder" },
        createdAt: at(60 + i),
      },
      {
        userId,
        category: "billing" as const,
        title: "Payment received",
        body: "Thanks! Your membership is active.",
        data: { kind: "receipt" },
        readAt: at(5000),
        createdAt: at(6000),
      },
    ]),
  );
}
