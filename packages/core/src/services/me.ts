import type { MeResponse, UpdateMeRequest, UserRole } from "@repo/contracts";
import { instructors, profiles, students, users, type Database } from "@repo/db";
import { eq } from "drizzle-orm";
import { requirePermission, type Actor, type RequestMeta } from "../auth/context";
import { AppError } from "../errors";
import { recordAudit } from "./audit";

const STUDENT_FIELDS = ["experienceLevel", "goals"] as const;

export function createMeService(deps: { db: Database }) {
  const { db } = deps;

  async function get(actor: Actor): Promise<MeResponse> {
    requirePermission(actor, "profile.read_own");
    const [row] = await db
      .select({ user: users, profile: profiles, student: students, instructor: instructors })
      .from(users)
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(students, eq(students.userId, users.id))
      .leftJoin(instructors, eq(instructors.userId, users.id))
      .where(eq(users.id, actor.userId));
    if (!row) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
    const { user, profile, student, instructor } = row;
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role as UserRole,
        status: user.status,
      },
      permissions: [...actor.permissions].sort(),
      profile: {
        phone: profile?.phone ?? null,
        city: profile?.city ?? null,
        timeZone: profile?.timeZone ?? "Asia/Kolkata",
        bio: profile?.bio ?? null,
      },
      student:
        user.role === "student" && student
          ? { experienceLevel: student.experienceLevel, goals: student.goals }
          : null,
      instructor:
        user.role === "instructor" && instructor
          ? {
              slug: instructor.slug,
              title: instructor.title,
              specialties: instructor.specialties,
              isPublic: instructor.isPublic,
            }
          : null,
    };
  }

  /** Updates the caller's own profile in one transaction, with an audit entry. */
  async function update(
    actor: Actor,
    input: UpdateMeRequest,
    meta: RequestMeta,
  ): Promise<MeResponse> {
    requirePermission(actor, "profile.update_own");
    const studentFieldsUsed = STUDENT_FIELDS.filter((f) => input[f] !== undefined);
    if (studentFieldsUsed.length > 0 && actor.role !== "student") {
      throw new AppError("VALIDATION_FAILED", "These fields apply to student accounts only.", {
        details: Object.fromEntries(
          studentFieldsUsed.map((f) => [f, ["Only for student accounts"]]),
        ),
      });
    }

    await db.transaction(async (tx) => {
      if (input.name !== undefined) {
        await tx.update(users).set({ name: input.name }).where(eq(users.id, actor.userId));
      }
      const profilePatch = {
        ...(input.phone !== undefined && { phone: input.phone }),
        ...(input.city !== undefined && { city: input.city }),
        ...(input.timeZone !== undefined && { timeZone: input.timeZone }),
        ...(input.bio !== undefined && { bio: input.bio }),
      };
      if (Object.keys(profilePatch).length > 0) {
        await tx
          .insert(profiles)
          .values({ userId: actor.userId, ...profilePatch })
          .onConflictDoUpdate({ target: profiles.userId, set: profilePatch });
      }
      if (studentFieldsUsed.length > 0) {
        const studentPatch = {
          ...(input.experienceLevel !== undefined && { experienceLevel: input.experienceLevel }),
          ...(input.goals !== undefined && { goals: input.goals }),
        };
        await tx
          .insert(students)
          .values({ userId: actor.userId, ...studentPatch })
          .onConflictDoUpdate({ target: students.userId, set: studentPatch });
      }
      await recordAudit(tx, {
        actor,
        action: "profile.updated",
        entityType: "user",
        entityId: actor.userId,
        after: { fields: Object.keys(input).sort() },
        meta,
      });
    });

    return get({ ...actor, name: input.name ?? actor.name });
  }

  return { get, update };
}

export type MeService = ReturnType<typeof createMeService>;
