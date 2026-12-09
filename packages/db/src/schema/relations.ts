import { relations } from "drizzle-orm";
import { accounts, sessions, users, verifications } from "./auth";
import { attendanceRecords, batchMembers, batches, classSchedules, classSessions } from "./batches";
import {
  paymentEvents,
  payments,
  studentSubscriptions,
  subscriptionAddons,
  subscriptionPlans,
  subscriptions,
} from "./billing";
import {
  announcements,
  batchMessageReads,
  batchMessages,
  learningMaterials,
  messageAttachments,
  notifications,
} from "./communication";
import { instructors, profiles, students } from "./people";
import { auditLogs } from "./platform";
import { permissions, rolePermissions, roles } from "./rbac";

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
  rolePermissions: many(rolePermissions),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, { fields: [rolePermissions.roleKey], references: [roles.key] }),
  permission: one(permissions, {
    fields: [rolePermissions.permissionKey],
    references: [permissions.key],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  roleRef: one(roles, { fields: [users.role], references: [roles.key] }),
  profile: one(profiles),
  instructor: one(instructors),
  student: one(students),
  sessions: many(sessions),
  accounts: many(accounts),
  batchMemberships: many(batchMembers, { relationName: "member" }),
  notifications: many(notifications),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const verificationsRelations = relations(verifications, () => ({}));

export const profilesRelations = relations(profiles, ({ one }) => ({
  user: one(users, { fields: [profiles.userId], references: [users.id] }),
}));

export const instructorsRelations = relations(instructors, ({ one }) => ({
  user: one(users, { fields: [instructors.userId], references: [users.id] }),
}));

export const studentsRelations = relations(students, ({ one }) => ({
  user: one(users, { fields: [students.userId], references: [users.id] }),
}));

export const batchesRelations = relations(batches, ({ many }) => ({
  members: many(batchMembers),
  schedules: many(classSchedules),
  sessions: many(classSessions),
  messages: many(batchMessages),
  announcements: many(announcements),
  materials: many(learningMaterials),
}));

export const batchMembersRelations = relations(batchMembers, ({ one }) => ({
  batch: one(batches, { fields: [batchMembers.batchId], references: [batches.id] }),
  user: one(users, {
    fields: [batchMembers.userId],
    references: [users.id],
    relationName: "member",
  }),
}));

export const classSchedulesRelations = relations(classSchedules, ({ one, many }) => ({
  batch: one(batches, { fields: [classSchedules.batchId], references: [batches.id] }),
  sessions: many(classSessions),
}));

export const classSessionsRelations = relations(classSessions, ({ one, many }) => ({
  batch: one(batches, { fields: [classSessions.batchId], references: [batches.id] }),
  schedule: one(classSchedules, {
    fields: [classSessions.scheduleId],
    references: [classSchedules.id],
  }),
  instructor: one(users, { fields: [classSessions.instructorId], references: [users.id] }),
  attendance: many(attendanceRecords),
  materials: many(learningMaterials),
}));

export const attendanceRecordsRelations = relations(attendanceRecords, ({ one }) => ({
  session: one(classSessions, {
    fields: [attendanceRecords.classSessionId],
    references: [classSessions.id],
  }),
  student: one(users, { fields: [attendanceRecords.studentId], references: [users.id] }),
}));

export const subscriptionPlansRelations = relations(subscriptionPlans, ({ many }) => ({
  items: many(studentSubscriptions),
}));

export const subscriptionAddonsRelations = relations(subscriptionAddons, ({ many }) => ({
  items: many(studentSubscriptions),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  student: one(users, { fields: [subscriptions.studentId], references: [users.id] }),
  items: many(studentSubscriptions),
  payments: many(payments),
}));

export const studentSubscriptionsRelations = relations(studentSubscriptions, ({ one }) => ({
  subscription: one(subscriptions, {
    fields: [studentSubscriptions.subscriptionId],
    references: [subscriptions.id],
  }),
  student: one(users, { fields: [studentSubscriptions.studentId], references: [users.id] }),
  plan: one(subscriptionPlans, {
    fields: [studentSubscriptions.planId],
    references: [subscriptionPlans.id],
  }),
  addon: one(subscriptionAddons, {
    fields: [studentSubscriptions.addonId],
    references: [subscriptionAddons.id],
  }),
  parentItem: one(studentSubscriptions, {
    fields: [studentSubscriptions.parentItemId],
    references: [studentSubscriptions.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  student: one(users, { fields: [payments.studentId], references: [users.id] }),
  subscription: one(subscriptions, {
    fields: [payments.subscriptionId],
    references: [subscriptions.id],
  }),
  events: many(paymentEvents),
}));

export const paymentEventsRelations = relations(paymentEvents, ({ one }) => ({
  payment: one(payments, { fields: [paymentEvents.paymentId], references: [payments.id] }),
}));

export const batchMessagesRelations = relations(batchMessages, ({ one, many }) => ({
  batch: one(batches, { fields: [batchMessages.batchId], references: [batches.id] }),
  author: one(users, { fields: [batchMessages.authorId], references: [users.id] }),
  replyTo: one(batchMessages, {
    fields: [batchMessages.replyToId],
    references: [batchMessages.id],
  }),
  attachments: many(messageAttachments),
}));

export const messageAttachmentsRelations = relations(messageAttachments, ({ one }) => ({
  batch: one(batches, { fields: [messageAttachments.batchId], references: [batches.id] }),
  message: one(batchMessages, {
    fields: [messageAttachments.messageId],
    references: [batchMessages.id],
  }),
  uploader: one(users, { fields: [messageAttachments.uploadedBy], references: [users.id] }),
}));

export const batchMessageReadsRelations = relations(batchMessageReads, ({ one }) => ({
  batch: one(batches, { fields: [batchMessageReads.batchId], references: [batches.id] }),
  user: one(users, { fields: [batchMessageReads.userId], references: [users.id] }),
}));

export const announcementsRelations = relations(announcements, ({ one }) => ({
  batch: one(batches, { fields: [announcements.batchId], references: [batches.id] }),
  author: one(users, { fields: [announcements.authorId], references: [users.id] }),
}));

export const learningMaterialsRelations = relations(learningMaterials, ({ one }) => ({
  batch: one(batches, { fields: [learningMaterials.batchId], references: [batches.id] }),
  session: one(classSessions, {
    fields: [learningMaterials.classSessionId],
    references: [classSessions.id],
  }),
  createdByUser: one(users, { fields: [learningMaterials.createdBy], references: [users.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, { fields: [auditLogs.actorId], references: [users.id] }),
}));
