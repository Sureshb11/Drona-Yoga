import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./columns";
import { experienceLevelEnum } from "./enums";
import { users } from "./auth";

/** Contact and preference details shared by every role (1:1 with users). */
export const profiles = pgTable("profiles", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "restrict" }),
  phone: text("phone"),
  city: text("city"),
  timeZone: text("time_zone").notNull().default("Asia/Kolkata"),
  bio: text("bio"),
  ...timestamps,
});

/** Instructor details (1:1 with a user whose role is instructor). */
export const instructors = pgTable(
  "instructors",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    specialties: text("specialties")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    certifications: text("certifications")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    languages: text("languages")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    yearsExperience: integer("years_experience").notNull().default(0),
    /** Shown on the public site only when true. */
    isPublic: boolean("is_public").notNull().default(false),
    featured: boolean("featured").notNull().default(false),
    ...timestamps,
  },
  (t) => [check("instructors_years_experience_check", sql`${t.yearsExperience} between 0 and 80`)],
);

/** Student details (1:1 with a user whose role is student). */
export const students = pgTable(
  "students",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "restrict" }),
    experienceLevel: experienceLevelEnum("experience_level").notNull().default("beginner"),
    goals: text("goals")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    dateOfBirth: date("date_of_birth", { mode: "string" }),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    ...timestamps,
  },
  (t) => [index("students_experience_level_idx").on(t.experienceLevel)],
);
