import type { UserRole } from "@repo/contracts";

/** How roles read in the app (the server's names are "super_admin", "instructor", "student"). */
export const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: "Admin",
  instructor: "Teacher",
  student: "Student",
};

/** "a teacher", for sentences. */
export const A_ROLE: Record<UserRole, string> = {
  super_admin: "an admin",
  instructor: "a teacher",
  student: "a student",
};

export const BATCH_STATUS_LABEL = {
  draft: "Draft",
  active: "Active",
  archived: "Archived",
} as const;
export const LEVEL_LABEL = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
} as const;
export const POSTING_LABEL = {
  everyone: "Everyone can post",
  instructors: "Only teachers post",
} as const;
export const WEEKDAY_OPTIONS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
] as const;

export const ENTITLEMENT_LABEL = {
  "live.base": "Live classes",
  "classroom.interactive": "Interactive classroom",
  "classroom.premium": "Premium classroom",
  "recordings.access": "Recorded classes",
  "coaching.additional": "Extra coaching",
} as const;
