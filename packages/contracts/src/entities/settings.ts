import { emailSchema } from "@repo/validation";
import { z } from "zod";

/** Admin-editable platform settings (BUSINESS-RULES.md). */
export const appSettingsSchema = z.object({
  joinWindowMinutes: z.number().int().min(0).max(120),
  gracePeriodDays: z.number().int().min(0).max(30),
  attendanceThresholdPercent: z.number().int().min(1).max(100),
  recordingEnabled: z.boolean(),
  studentJoinRequests: z.boolean(),
  maxParticipants: z.object({
    regular: z.number().int().positive().max(1000),
    interactive: z.number().int().positive().max(200),
    premium: z.number().int().positive().max(100),
  }),
  supportEmail: emailSchema,
  renewalReminderDays: z.array(z.number().int().min(1).max(60)).max(5),
});
export type AppSettings = z.infer<typeof appSettingsSchema>;
