import { pgEnum } from "drizzle-orm/pg-core";
import {
  ATTACHMENT_KINDS,
  ATTENDANCE_STATUSES,
  BATCH_MEMBER_ROLES,
  BATCH_STATUSES,
  CLASS_SESSION_STATUSES,
  CLASSROOM_MODES,
  ENTITLEMENT_KEYS,
  ENROLLMENT_STATUSES,
  EXPERIENCE_LEVELS,
  MATERIAL_KINDS,
  NOTIFICATION_CATEGORIES,
  PAYMENT_EVENT_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  POSTING_MODES,
  PUSH_PLATFORMS,
  RECORDING_STATUSES,
  SUBSCRIPTION_ITEM_KINDS,
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
  USER_STATUSES,
} from "@repo/contracts";

// Postgres enums mirror the contract enums, so the database and the API can never disagree.
// Adding a value is an additive migration; removing or renaming one needs explicit approval.
export const userStatusEnum = pgEnum("user_status", USER_STATUSES);
export const experienceLevelEnum = pgEnum("experience_level", EXPERIENCE_LEVELS);
export const batchStatusEnum = pgEnum("batch_status", BATCH_STATUSES);
export const batchMemberRoleEnum = pgEnum("batch_member_role", BATCH_MEMBER_ROLES);
export const membershipStatusEnum = pgEnum("membership_status", ENROLLMENT_STATUSES);
export const classroomModeEnum = pgEnum("classroom_mode", CLASSROOM_MODES);
export const classSessionStatusEnum = pgEnum("class_session_status", CLASS_SESSION_STATUSES);
export const attendanceStatusEnum = pgEnum("attendance_status", ATTENDANCE_STATUSES);
export const subscriptionStatusEnum = pgEnum("subscription_status", SUBSCRIPTION_STATUSES);
export const subscriptionSourceEnum = pgEnum("subscription_source", SUBSCRIPTION_SOURCES);
export const subscriptionItemKindEnum = pgEnum("subscription_item_kind", SUBSCRIPTION_ITEM_KINDS);
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUSES);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);
export const paymentEventStatusEnum = pgEnum("payment_event_status", PAYMENT_EVENT_STATUSES);
export const materialKindEnum = pgEnum("material_kind", MATERIAL_KINDS);
export const notificationCategoryEnum = pgEnum("notification_category", NOTIFICATION_CATEGORIES);
export const entitlementKeyEnum = pgEnum("entitlement_key", ENTITLEMENT_KEYS);
export const postingModeEnum = pgEnum("posting_mode", POSTING_MODES);
export const attachmentKindEnum = pgEnum("attachment_kind", ATTACHMENT_KINDS);
export const recordingStatusEnum = pgEnum("recording_status", RECORDING_STATUSES);
export const pushPlatformEnum = pgEnum("push_platform", PUSH_PLATFORMS);
