import { z } from "zod";

/** One role per account (DECISIONS.md D-09). */
export const USER_ROLES = ["super_admin", "instructor", "student"] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

/** The three classroom modes, served by a single classroom engine (BUSINESS-RULES.md §4). */
export const CLASSROOM_MODES = ["regular", "interactive", "premium"] as const;
export const classroomModeSchema = z.enum(CLASSROOM_MODES);
export type ClassroomMode = z.infer<typeof classroomModeSchema>;

/**
 * Entitlement keys are fixed in code (so they can be enforced) and attached to plans by admins.
 * `classroom.premium` implies `classroom.interactive`.
 */
export const ENTITLEMENT_KEYS = [
  "live.base",
  "classroom.interactive",
  "classroom.premium",
  "recordings.access",
  "coaching.additional",
] as const;
export const entitlementKeySchema = z.enum(ENTITLEMENT_KEYS);
export type EntitlementKey = z.infer<typeof entitlementKeySchema>;

export const PLAN_KINDS = ["base", "addon"] as const;
export const planKindSchema = z.enum(PLAN_KINDS);
export type PlanKind = z.infer<typeof planKindSchema>;

export const SUBSCRIPTION_STATUSES = [
  "pending_payment",
  "active",
  "grace",
  "expired",
  "cancelled",
  "refunded",
] as const;
export const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const ENROLLMENT_STATUSES = ["requested", "active", "removed", "left"] as const;
export const enrollmentStatusSchema = z.enum(ENROLLMENT_STATUSES);
export type EnrollmentStatus = z.infer<typeof enrollmentStatusSchema>;

export const CLASS_SESSION_STATUSES = ["scheduled", "live", "completed", "cancelled"] as const;
export const classSessionStatusSchema = z.enum(CLASS_SESSION_STATUSES);
export type ClassSessionStatus = z.infer<typeof classSessionStatusSchema>;

export const ATTENDANCE_STATUSES = ["present", "partial", "absent", "excused"] as const;
export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);
export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;

/**
 * Permission keys checked by the server (RBAC). Roles are granted permissions through the
 * role_permissions table; the defaults are seeded by a migration. Clients may read a user's
 * permissions to shape their UI, but the server re-checks every request.
 */
export const PERMISSIONS = [
  "profile.read_own",
  "profile.update_own",
  "users.read",
  "users.manage",
  "audit_logs.read",
  "batches.manage",
  "batches.read_assigned",
  "batches.read_enrolled",
  "classes.manage_assigned",
  "classes.join",
  "batch_members.manage_assigned",
  "attendance.manage_assigned",
  "attendance.read_own",
  "materials.manage_assigned",
  "materials.read_enrolled",
  "messages.post",
  "messages.moderate",
  "announcements.publish",
  "plans.manage",
  "subscriptions.manage",
  "subscriptions.read_own",
  "subscriptions.purchase",
  "payments.read_all",
  "payments.read_own",
  "reports.read",
  "settings.manage",
] as const;
export const permissionSchema = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof permissionSchema>;

/** How a user belongs to a batch. One primary instructor per batch. */
export const BATCH_MEMBER_ROLES = [
  "primary_instructor",
  "assistant_instructor",
  "student",
] as const;
export const batchMemberRoleSchema = z.enum(BATCH_MEMBER_ROLES);
export type BatchMemberRole = z.infer<typeof batchMemberRoleSchema>;

/** A student subscription item grants either a base plan or an add-on. */
export const SUBSCRIPTION_ITEM_KINDS = ["plan", "addon"] as const;
export const subscriptionItemKindSchema = z.enum(SUBSCRIPTION_ITEM_KINDS);
export type SubscriptionItemKind = z.infer<typeof subscriptionItemKindSchema>;

/** Processing state of an inbound payment provider event (webhook). */
export const PAYMENT_EVENT_STATUSES = ["received", "processed", "ignored", "failed"] as const;
export const paymentEventStatusSchema = z.enum(PAYMENT_EVENT_STATUSES);
export type PaymentEventStatus = z.infer<typeof paymentEventStatusSchema>;

export const NOTIFICATION_CATEGORIES = ["class", "batch", "billing", "account", "system"] as const;
export const notificationCategorySchema = z.enum(NOTIFICATION_CATEGORIES);
export type NotificationCategory = z.infer<typeof notificationCategorySchema>;

/** Who may post in a batch group. "instructors": instructors and admins only (announcement mode). */
export const POSTING_MODES = ["everyone", "instructors"] as const;
export const postingModeSchema = z.enum(POSTING_MODES);
export type PostingMode = z.infer<typeof postingModeSchema>;

/** Message attachment kinds. Images display inline; documents download. */
export const ATTACHMENT_KINDS = ["image", "document"] as const;
export const attachmentKindSchema = z.enum(ATTACHMENT_KINDS);
export type AttachmentKind = z.infer<typeof attachmentKindSchema>;

/** Device platforms that register for push notifications. */
export const PUSH_PLATFORMS = ["ios", "android"] as const;
export const pushPlatformSchema = z.enum(PUSH_PLATFORMS);
export type PushPlatform = z.infer<typeof pushPlatformSchema>;
