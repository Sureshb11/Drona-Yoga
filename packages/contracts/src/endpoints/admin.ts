import { emailSchema, isoDateTimeSchema, personNameSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope, listEnvelope } from "../envelope";
import { userRoleSchema } from "../enums";
import { userStatusSchema } from "../entities/users";

/** GET /api/v1/admin/users query. Cursor pagination, newest first. */
export const listUsersQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  role: userRoleSchema.optional(),
  status: userStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const adminUserSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  role: userRoleSchema,
  status: userStatusSchema,
  createdAt: isoDateTimeSchema,
  lastActiveAt: isoDateTimeSchema.nullable(),
  /** True for an invited account that has not chosen its first password yet. */
  invitePending: z.boolean(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

/** PATCH /api/v1/admin/users/{id}: change role and/or status. Recorded in the audit log. */
export const updateUserRequestSchema = z
  .object({
    role: userRoleSchema,
    status: z.enum(["active", "suspended"]),
    reason: z.string().trim().min(3).max(500),
  })
  .partial({ role: true, status: true })
  .strict()
  .refine((v) => v.role !== undefined || v.status !== undefined, {
    message: "Provide a role or a status",
  });
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

/**
 * POST /api/v1/admin/users/invite: an admin invites an instructor by email. The account is
 * created at once and the person chooses a first password from the emailed link (valid 7 days).
 * Admins are created only by the seed or CLI, so `role` is always "instructor".
 */
export const inviteUserRequestSchema = z
  .object({
    name: personNameSchema,
    email: emailSchema,
    role: z.literal("instructor"),
  })
  .strict();
export type InviteUserRequest = z.infer<typeof inviteUserRequestSchema>;

/** GET /api/v1/admin/audit-logs query. */
export const listAuditLogsQuerySchema = z.object({
  entityType: z.string().trim().min(1).max(60).optional(),
  entityId: z.string().trim().min(1).max(100).optional(),
  actorId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export const auditLogSchema = z.object({
  id: uuidSchema,
  actorId: uuidSchema.nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown(),
  after: z.unknown(),
  requestId: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type AuditLogEntry = z.infer<typeof auditLogSchema>;

export const adminUserEnvelopeSchema = dataEnvelope(adminUserSchema);
export const adminUserListEnvelopeSchema = listEnvelope(adminUserSchema);
export const auditLogListEnvelopeSchema = listEnvelope(auditLogSchema);
