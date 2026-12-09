import type { Batch, Enrollment } from "@repo/contracts";
import { devId } from "./ids";
import { INSTRUCTOR_PROFILES, STUDENTS } from "./people";

const instructor = (n: number) => INSTRUCTOR_PROFILES[n - 1]!.userId;
const student = (n: number) => STUDENTS[n - 1]!.id;

export const BATCHES: Batch[] = [
  {
    id: devId("bat", 1),
    name: "Morning Hatha Foundations",
    programSlug: "hatha-foundations",
    description:
      "An unhurried start to the day: alignment-focused Hatha with plenty of modifications.",
    level: "beginner",
    primaryInstructorId: instructor(1),
    assistantInstructorIds: [],
    timezone: "Asia/Kolkata",
    capacity: 40,
    enrolledCount: 0,
    defaultMode: "regular",
    status: "active",
    schedule: [{ weekdays: [1, 3, 5], startTime: "06:30", durationMinutes: 60 }],
    startedOn: "2026-07-06",
  },
  {
    id: devId("bat", 2),
    name: "Evening Vinyasa Flow",
    programSlug: "vinyasa-flow",
    description:
      "After-work flows that build heat, strength and focus, with live posture feedback.",
    level: "intermediate",
    primaryInstructorId: instructor(2),
    assistantInstructorIds: [instructor(1)],
    timezone: "Asia/Kolkata",
    capacity: 24,
    enrolledCount: 0,
    defaultMode: "interactive",
    status: "active",
    schedule: [{ weekdays: [2, 4], startTime: "18:30", durationMinutes: 60 }],
    startedOn: "2026-08-04",
  },
  {
    id: devId("bat", 3),
    name: "Prenatal Care",
    programSlug: "prenatal-care",
    description: "Gentle, supportive practice for every trimester in a small, caring group.",
    level: "all",
    primaryInstructorId: instructor(3),
    assistantInstructorIds: [],
    timezone: "Asia/Kolkata",
    capacity: 16,
    enrolledCount: 0,
    defaultMode: "interactive",
    status: "active",
    schedule: [{ weekdays: [1, 4], startTime: "10:00", durationMinutes: 45 }],
    startedOn: "2026-09-07",
  },
  {
    id: devId("bat", 4),
    name: "Breath & Stillness",
    programSlug: "breath-and-stillness",
    description: "Thirty minutes of pranayama and meditation to begin the day with clarity.",
    level: "all",
    primaryInstructorId: instructor(4),
    assistantInstructorIds: [],
    timezone: "Asia/Kolkata",
    capacity: 150,
    enrolledCount: 0,
    defaultMode: "regular",
    status: "active",
    schedule: [{ weekdays: [1, 2, 3, 4, 5, 6], startTime: "07:45", durationMinutes: 30 }],
    startedOn: "2026-06-01",
  },
  {
    id: devId("bat", 5),
    name: "Weekend Strength Lab",
    programSlug: "strength-and-mobility",
    description: "Longer weekend sessions in HD: strength, mobility and recovery with recordings.",
    level: "intermediate",
    primaryInstructorId: instructor(2),
    assistantInstructorIds: [],
    timezone: "Asia/Kolkata",
    capacity: 20,
    enrolledCount: 0,
    defaultMode: "premium",
    status: "active",
    schedule: [{ weekdays: [0, 6], startTime: "08:00", durationMinutes: 75 }],
    startedOn: "2026-08-08",
  },
  {
    id: devId("bat", 6),
    name: "Yoga for Back Care",
    programSlug: "back-care",
    description: "Therapeutic batch for desk workers. Opening in January.",
    level: "beginner",
    primaryInstructorId: instructor(1),
    assistantInstructorIds: [],
    timezone: "Asia/Kolkata",
    capacity: 30,
    enrolledCount: 0,
    defaultMode: "regular",
    status: "draft",
    schedule: [{ weekdays: [2, 4], startTime: "07:00", durationMinutes: 45 }],
    startedOn: "2027-01-05",
  },
];

/** [batch number, student numbers…]. Student 1 (Ananya) is in batches 1, 2 and 5. */
const ROSTERS: Array<[number, number[]]> = [
  [1, [1, 2, 6, 9, 10, 12, 13, 15]],
  [2, [1, 3, 5, 7, 11, 14, 16]],
  [3, [4, 8]],
  [4, [2, 6, 9, 12, 15, 10]],
  [5, [1, 3, 5, 7, 14]],
];

export const ENROLLMENTS: Enrollment[] = ROSTERS.flatMap(([b, students]) =>
  students.map((s, i) => ({
    batchId: devId("bat", b),
    studentId: student(s),
    status: s === 13 ? "requested" : s === 16 ? "removed" : "active",
    enrolledAt: new Date(Date.UTC(2026, 8 + (i % 3), 3 + i * 2, 4, 0)).toISOString(),
  })),
);

for (const batch of BATCHES) {
  batch.enrolledCount = ENROLLMENTS.filter(
    (e) => e.batchId === batch.id && e.status === "active",
  ).length;
}
