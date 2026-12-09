import { isoDateTimeSchema, uuidSchema } from "@repo/validation";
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
