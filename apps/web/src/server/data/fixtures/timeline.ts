import type {
  Announcement,
  AttendanceRecord,
  ClassSession,
  Material,
  Message,
  Notification,
  Payment,
  Subscription,
} from "@repo/contracts";
import { BATCHES, ENROLLMENTS } from "./batches";
import { PLANS } from "./catalog";
import { devId, seeded } from "./ids";
import { PERSONAS, STUDENTS } from "./people";

/**
 * Time-dependent development data, generated relative to `now` so "upcoming" is always upcoming.
 * Mirrors what the real session generator and billing records will produce.
 */
export interface Timeline {
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  subscriptions: Subscription[];
  payments: Payment[];
  messages: Message[];
  announcements: Announcement[];
  materials: Material[];
  notifications: Notification[];
}

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Batches all run in Asia/Kolkata (fixed UTC+05:30, no DST) in the development data. */
function istDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}
function istWeekday(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00+05:30`).getUTCDay();
}

const SESSION_TITLES: Record<string, string[]> = {
  "hatha-foundations": [
    "Grounding and breath",
    "Standing poses: alignment",
    "Gentle hip openers",
    "Twists and core",
    "Backbends with care",
    "Balance and focus",
  ],
  "vinyasa-flow": [
    "Sun salutation variations",
    "Flow to warrior III",
    "Core fire flow",
    "Heart-opening flow",
    "Twisting flow",
  ],
  "prenatal-care": [
    "Breath for comfort",
    "Pelvic floor awareness",
    "Restorative support",
    "Standing strength, gently",
  ],
  "breath-and-stillness": [
    "Nadi shodhana",
    "Box breathing and body scan",
    "Bhramari and stillness",
    "Ujjayi and focus",
    "Kapalabhati basics",
    "Yoga nidra",
  ],
  "strength-and-mobility": [
    "Hip mobility lab",
    "Shoulder strength and stability",
    "Posterior chain strength",
    "Active recovery",
  ],
};

const SESSION_FOCUS: Record<string, string> = {
  "Grounding and breath": "Diaphragmatic breathing, mountain pose and gentle forward folds.",
  "Standing poses: alignment": "Warrior I and II, triangle, and safe knee alignment.",
  "Hip mobility lab": "90/90 transitions, lizard variations and loaded hip openers.",
  "Sun salutation variations": "Three sun salutation styles with breath counts.",
};

function buildSessions(now: Date): ClassSession[] {
  const sessions: ClassSession[] = [];
  let counter = 0;
  for (const batch of BATCHES.filter((b) => b.status === "active")) {
    const titles = SESSION_TITLES[batch.programSlug] ?? ["Practice"];
    for (const rule of batch.schedule) {
      for (let offset = -28; offset <= 14; offset++) {
        const key = istDate(new Date(now.getTime() + offset * DAY));
        if (!rule.weekdays.includes(istWeekday(key))) continue;
        const startsAt = new Date(`${key}T${rule.startTime}:00+05:30`);
        const endsAt = new Date(startsAt.getTime() + rule.durationMinutes * 60_000);
        counter += 1;
        const id = devId("ses", counter);
        const title = titles[counter % titles.length]!;
        const cancelled = seeded(`${id}-cancel`) < 0.04;
        const status: ClassSession["status"] = cancelled
          ? "cancelled"
          : endsAt <= now
            ? "completed"
            : startsAt <= now
              ? "live"
              : "scheduled";
        sessions.push({
          id,
          batchId: batch.id,
          title,
          focus: SESSION_FOCUS[title] ?? null,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          mode: batch.defaultMode,
          status,
        });
      }
    }
  }
  return sessions.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

function buildAttendance(sessions: ClassSession[]): AttendanceRecord[] {
  const records: AttendanceRecord[] = [];
  for (const session of sessions.filter((s) => s.status === "completed")) {
    const minutes =
      (new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60_000;
    const roster = ENROLLMENTS.filter(
      (e) => e.batchId === session.batchId && e.status === "active",
    );
    for (const enrollment of roster) {
      const r = seeded(`${session.id}-${enrollment.studentId}`);
      const bias = enrollment.studentId === PERSONAS.student.id ? 0.06 : 0;
      const status: AttendanceRecord["status"] =
        r < 0.78 + bias
          ? "present"
          : r < 0.9 + bias / 2
            ? "partial"
            : r < 0.97
              ? "absent"
              : "excused";
      records.push({
        classSessionId: session.id,
        studentId: enrollment.studentId,
        status,
        connectedMinutes:
          status === "present"
            ? Math.round(minutes * (0.85 + r * 0.15))
            : status === "partial"
              ? Math.round(minutes * 0.35)
              : 0,
      });
    }
  }
  return records;
}

const plan = (code: string) => PLANS.find((p) => p.code === code)!;

interface BillingSeed {
  student: number;
  base: string;
  /** Days since the current term started (negative ⇒ term ended that many days ago). */
  startedDaysAgo: number;
  addons: string[];
  terms: number;
  failedOnce?: boolean;
  refundedOnce?: boolean;
}

const BILLING: BillingSeed[] = [
  {
    student: 1,
    base: "base_quarterly",
    startedDaysAgo: 40,
    addons: ["addon_interactive"],
    terms: 2,
  },
  { student: 2, base: "base_monthly", startedDaysAgo: 27, addons: [], terms: 4 },
  { student: 3, base: "base_half_yearly", startedDaysAgo: 75, addons: ["addon_premium"], terms: 1 },
  {
    student: 4,
    base: "base_quarterly",
    startedDaysAgo: 60,
    addons: ["addon_interactive"],
    terms: 1,
  },
  {
    student: 5,
    base: "base_annual",
    startedDaysAgo: 170,
    addons: ["addon_premium", "addon_recordings"],
    terms: 1,
  },
  { student: 6, base: "base_monthly", startedDaysAgo: 12, addons: [], terms: 2, failedOnce: true },
  { student: 7, base: "base_quarterly", startedDaysAgo: 20, addons: ["addon_premium"], terms: 2 },
  { student: 8, base: "base_monthly", startedDaysAgo: 32, addons: ["addon_interactive"], terms: 3 },
  { student: 9, base: "base_half_yearly", startedDaysAgo: 100, addons: [], terms: 1 },
  { student: 10, base: "base_monthly", startedDaysAgo: 9, addons: [], terms: 1 },
  {
    student: 11,
    base: "base_quarterly",
    startedDaysAgo: 95,
    addons: ["addon_interactive"],
    terms: 1,
    refundedOnce: true,
  },
  { student: 12, base: "base_annual", startedDaysAgo: 200, addons: ["addon_coaching"], terms: 1 },
  { student: 14, base: "base_monthly", startedDaysAgo: 18, addons: ["addon_premium"], terms: 3 },
  { student: 15, base: "base_monthly", startedDaysAgo: 4, addons: [], terms: 2 },
  { student: 16, base: "base_monthly", startedDaysAgo: 50, addons: [], terms: 2 },
];

function buildBilling(now: Date): Pick<Timeline, "subscriptions" | "payments"> {
  const subscriptions: Subscription[] = [];
  const payments: Payment[] = [];
  let subN = 0;
  let payN = 0;
  let receipt = 0;

  const pay = (
    userId: string,
    at: Date,
    items: Array<{ code: string; amountPaise?: number }>,
    status: Payment["status"],
    seed: string,
  ) => {
    payN += 1;
    receipt += 1;
    const methods: Payment["method"][] = ["upi", "upi", "card", "netbanking", "wallet"];
    const lineItems = items.map(({ code, amountPaise }) => {
      const p = plan(code);
      return { planId: p.id, label: p.name, amountPaise: amountPaise ?? p.pricePaise };
    });
    payments.push({
      id: devId("pay", payN),
      userId,
      receiptNumber: `RCPT-${at.getUTCFullYear()}-${String(receipt).padStart(5, "0")}`,
      amountPaise: lineItems.reduce((sum, i) => sum + i.amountPaise, 0),
      currency: "INR",
      status,
      method: methods[Math.floor(seeded(seed) * methods.length)]!,
      lineItems,
      createdAt: at.toISOString(),
    });
  };

  for (const seed of BILLING) {
    const student = STUDENTS[seed.student - 1]!;
    const base = plan(seed.base);
    const termDays = base.durationMonths * 30;
    const currentStart = new Date(now.getTime() - seed.startedDaysAgo * DAY);
    const currentEnd = new Date(currentStart.getTime() + termDays * DAY);

    // Earlier terms (expired) and their payments.
    for (let t = seed.terms - 1; t >= 1; t--) {
      const start = new Date(currentStart.getTime() - t * termDays * DAY);
      if (now.getTime() - start.getTime() > 200 * DAY) continue;
      subN += 1;
      subscriptions.push({
        id: devId("sub", subN),
        userId: student.id,
        planId: base.id,
        parentSubscriptionId: null,
        status: "expired",
        source: "purchase",
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + termDays * DAY).toISOString(),
      });
      if (seed.failedOnce && t === 1) {
        pay(
          student.id,
          new Date(start.getTime() - 2 * HOUR),
          [{ code: seed.base }],
          "failed",
          `${student.id}-f`,
        );
      }
      pay(student.id, start, [{ code: seed.base }], "captured", `${student.id}-${t}`);
    }

    // Current term.
    const daysLeft = (currentEnd.getTime() - now.getTime()) / DAY;
    const isSuspended = student.status === "suspended";
    const status: Subscription["status"] = isSuspended
      ? "cancelled"
      : daysLeft < -3
        ? "expired"
        : daysLeft < 0
          ? "grace"
          : seed.refundedOnce
            ? "refunded"
            : "active";
    subN += 1;
    const baseSubId = devId("sub", subN);
    subscriptions.push({
      id: baseSubId,
      userId: student.id,
      planId: base.id,
      parentSubscriptionId: null,
      status,
      source: seed.student === 12 ? "complimentary" : "purchase",
      startsAt: currentStart.toISOString(),
      endsAt: currentEnd.toISOString(),
    });

    const addonItems = seed.addons.map((code) => {
      const addon = plan(code);
      // Add-ons co-terminate with the base plan and are priced per month of the term (D-06 default).
      return { code, amountPaise: addon.pricePaise * base.durationMonths };
    });
    if (seed.student !== 12) {
      pay(
        student.id,
        currentStart,
        [{ code: seed.base }, ...addonItems],
        seed.refundedOnce ? "refunded" : "captured",
        `${student.id}-c`,
      );
    }
    for (const code of seed.addons) {
      subN += 1;
      subscriptions.push({
        id: devId("sub", subN),
        userId: student.id,
        planId: plan(code).id,
        parentSubscriptionId: baseSubId,
        status,
        source: seed.student === 12 ? "complimentary" : "purchase",
        startsAt: currentStart.toISOString(),
        endsAt: currentEnd.toISOString(),
      });
    }
  }

  // A checkout that has not completed yet.
  pay(
    STUDENTS[9]!.id,
    new Date(now.getTime() - 3 * HOUR),
    [{ code: "addon_interactive" }],
    "pending",
    "pending",
  );

  payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { subscriptions, payments };
}

const MESSAGE_SCRIPTS: Record<
  number,
  Array<[author: "instructor" | number, hoursAgo: number, body: string]>
> = {
  1: [
    [
      "instructor",
      70,
      "Good morning everyone! This week we're focusing on standing poses. Keep a yoga block or a thick book nearby.",
    ],
    [2, 69, "Will we need a strap as well? I only have a dupatta."],
    ["instructor", 68, "A dupatta works perfectly as a strap, Priya."],
    [1, 46, "Today's triangle pose cue about the back foot really helped my knee. Thank you!"],
    [12, 45, "Same here. My lower back felt much better after class."],
    ["instructor", 22, "Lovely to hear. Remember: comfort over depth. See you on Friday at 6:30."],
    [9, 3, "Is Friday's class still on? Long weekend plans 🙂"],
    [
      "instructor",
      2,
      "Yes, Friday is on as usual. The recording-free schedule continues next week too.",
    ],
  ],
  2: [
    [
      "instructor",
      50,
      "Great energy on Tuesday! Thursday's flow builds to warrior III, so warm up your hamstrings beforehand.",
    ],
    [3, 49, "Any tips for balancing? I keep wobbling in warrior III."],
    [
      "instructor",
      48,
      "Fix your gaze on one point on the floor and engage your standing leg. We'll break it down step by step.",
    ],
    [1, 26, "Could we do the core sequence again sometime? It was challenging but I loved it."],
    [5, 25, "+1 for the core fire flow!"],
    ["instructor", 6, "Noted. Core fire flow is on the plan for next week."],
  ],
  3: [
    [
      "instructor",
      30,
      "Gentle reminder to keep water close and to rest whenever you need to. Listening to your body comes first.",
    ],
    [4, 28, "Is it okay to practise lying on my back in the third trimester?"],
    [
      "instructor",
      27,
      "Good question, Sneha. We'll use an incline with cushions instead. I'll show the setup on Thursday.",
    ],
  ],
  4: [
    ["instructor", 20, "Tomorrow we'll try bhramari breathing. Find a quiet spot if you can."],
    [12, 19, "Looking forward to it. The box breathing has really helped my sleep."],
  ],
  5: [
    [
      "instructor",
      80,
      "Weekend crew! Saturday is hip mobility lab. Recordings from last week are now available for those with recording access.",
    ],
    [7, 78, "Thanks Rohan, the shoulder sequence recording has been great to practise with."],
    [1, 30, "Do we need any equipment for Sunday?"],
    ["instructor", 29, "Two blocks and a resistance band if you have one. A towel works too."],
  ],
};

function buildCommunication(
  now: Date,
): Pick<Timeline, "messages" | "announcements" | "materials" | "notifications"> {
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR).toISOString();
  const messages: Message[] = [];
  let msgN = 0;
  for (const [batchNumber, script] of Object.entries(MESSAGE_SCRIPTS)) {
    const batch = BATCHES[Number(batchNumber) - 1]!;
    for (const [author, hoursAgo, body] of script) {
      msgN += 1;
      messages.push({
        id: devId("msg", msgN),
        batchId: batch.id,
        authorId: author === "instructor" ? batch.primaryInstructorId : STUDENTS[author - 1]!.id,
        body,
        createdAt: at(hoursAgo),
        replyToId: null,
      });
    }
  }

  const ann = (
    n: number,
    batch: number,
    title: string,
    body: string,
    hoursAgo: number,
    pinned = false,
  ): Announcement => ({
    id: devId("ann", n),
    batchId: BATCHES[batch - 1]!.id,
    authorId: BATCHES[batch - 1]!.primaryInstructorId,
    title,
    body,
    pinned,
    publishedAt: at(hoursAgo),
  });
  const announcements: Announcement[] = [
    ann(
      1,
      1,
      "New sequence guide uploaded",
      "The standing poses guide for this month is now in Learning materials. Please review it before Monday.",
      30,
      true,
    ),
    ann(
      2,
      2,
      "Thursday class moves to 7:00 pm",
      "Next Thursday only, class starts at 7:00 pm instead of 6:30 pm. All other classes are unchanged.",
      52,
      true,
    ),
    ann(
      3,
      5,
      "Bring two blocks this weekend",
      "Saturday's hip mobility lab uses two blocks. Firm cushions work if you don't have blocks.",
      75,
    ),
    ann(
      4,
      3,
      "Welcome to our new members",
      "A warm welcome to everyone joining this month. Please share your trimester in your profile notes so I can prepare modifications.",
      120,
    ),
    ann(
      5,
      4,
      "Morning session timing",
      "Sessions now begin promptly at 7:45 am so we can end with a full five-minute rest.",
      200,
    ),
  ];

  const mat = (
    n: number,
    batch: number,
    title: string,
    description: string,
    kind: Material["kind"],
    daysAgo: number,
    extra: Partial<Material> = {},
  ): Material => ({
    id: devId("mat", n),
    batchId: BATCHES[batch - 1]!.id,
    classSessionId: null,
    title,
    description,
    kind,
    sizeBytes: null,
    durationMinutes: null,
    url: null,
    createdBy: BATCHES[batch - 1]!.primaryInstructorId,
    createdAt: new Date(now.getTime() - daysAgo * DAY).toISOString(),
    ...extra,
  });
  const materials: Material[] = [
    mat(
      1,
      1,
      "Standing poses sequence guide",
      "Illustrated guide to this month's standing sequence with alignment cues.",
      "pdf",
      1,
      { sizeBytes: 2_480_000 },
    ),
    mat(
      2,
      1,
      "Breathing basics",
      "Ten-minute audio practice for diaphragmatic breathing.",
      "audio",
      9,
      { sizeBytes: 9_600_000, durationMinutes: 10 },
    ),
    mat(
      3,
      1,
      "Setting up your practice space",
      "Checklist for a safe, comfortable home setup.",
      "pdf",
      21,
      { sizeBytes: 640_000 },
    ),
    mat(
      4,
      2,
      "Warrior III progressions",
      "Step-by-step progressions from last Thursday's class.",
      "video",
      3,
      { sizeBytes: 182_000_000, durationMinutes: 14 },
    ),
    mat(5, 2, "Core fire flow sheet", "Printable sequence card for the core flow.", "pdf", 8, {
      sizeBytes: 410_000,
    }),
    mat(
      6,
      2,
      "Hamstring warm-up routine",
      "Five-minute warm-up to do before evening flows.",
      "image",
      15,
      { sizeBytes: 1_200_000 },
    ),
    mat(
      7,
      3,
      "Trimester modification chart",
      "Which poses to modify or avoid in each trimester.",
      "pdf",
      5,
      { sizeBytes: 820_000 },
    ),
    mat(
      8,
      3,
      "Breathing for labour",
      "Guided audio for the breathing techniques we practise in class.",
      "audio",
      12,
      { sizeBytes: 14_200_000, durationMinutes: 18 },
    ),
    mat(
      9,
      4,
      "Nadi shodhana explained",
      "Background reading on alternate nostril breathing.",
      "link",
      6,
      { url: "https://example.com/nadi-shodhana" },
    ),
    mat(10, 4, "Yoga nidra (20 minutes)", "Recorded guided relaxation for evenings.", "audio", 14, {
      sizeBytes: 19_000_000,
      durationMinutes: 20,
    }),
    mat(
      11,
      5,
      "Hip mobility lab: recording",
      "Full recording of last Saturday's session (premium recording access).",
      "video",
      5,
      { sizeBytes: 640_000_000, durationMinutes: 75 },
    ),
    mat(
      12,
      5,
      "Mobility self-assessment",
      "Track your hip and shoulder range month to month.",
      "pdf",
      18,
      { sizeBytes: 350_000 },
    ),
  ];

  const me = PERSONAS.student.id;
  const ntf = (
    n: number,
    title: string,
    body: string,
    href: string | null,
    hoursAgo: number,
    read: boolean,
  ): Notification => ({
    id: devId("ntf", n),
    userId: me,
    title,
    body,
    href,
    createdAt: at(hoursAgo),
    readAt: read ? at(hoursAgo - 1) : null,
  });
  const notifications: Notification[] = [
    ntf(1, "Reply from Meera Iyer", "Yes, Friday is on as usual.", "/student/messages", 2, false),
    ntf(
      2,
      "New material in Morning Hatha",
      "Standing poses sequence guide",
      "/student/materials",
      30,
      false,
    ),
    ntf(
      3,
      "Class time change",
      "Evening Vinyasa on Thursday moves to 7:00 pm.",
      "/student/batches",
      52,
      true,
    ),
    ntf(
      4,
      "Premium class needs an add-on",
      "Weekend Strength Lab is a Premium classroom.",
      "/student/plans/add-ons",
      80,
      true,
    ),
    ntf(
      5,
      "Payment received",
      "Thank you, your Quarterly membership is active.",
      "/student/payments",
      960,
      true,
    ),
  ];

  return { messages, announcements, materials, notifications };
}

export function createTimeline(now: Date): Timeline {
  const sessions = buildSessions(now);
  return {
    sessions,
    attendance: buildAttendance(sessions),
    ...buildBilling(now),
    ...buildCommunication(now),
  };
}
