import type { AttendanceStatus } from "@repo/contracts";

/** Default share of the scheduled duration a student must be connected for to count as present. */
export const ATTENDANCE_THRESHOLD_PERCENT = 50;

export interface Segment {
  joinedAt: Date;
  /** null while the connection is still open. */
  leftAt: Date | null;
}

/**
 * Seconds connected, as the union of a student's connections (two devices or an overlapping
 * reconnect count once), with open connections closed at `until`.
 */
export function connectedSeconds(segments: Segment[], until: Date): number {
  const intervals = segments
    .map((s) => [s.joinedAt.getTime(), Math.min((s.leftAt ?? until).getTime(), until.getTime())])
    .filter(([start, end]) => end! > start!)
    .sort((a, b) => a[0]! - b[0]!) as [number, number][];
  let total = 0;
  let current: [number, number] | null = null;
  for (const [start, end] of intervals) {
    if (current && start <= current[1]) {
      current[1] = Math.max(current[1], end);
    } else {
      if (current) total += current[1] - current[0];
      current = [start, end];
    }
  }
  if (current) total += current[1] - current[0];
  return Math.floor(total / 1000);
}

/** present at or above the threshold of the scheduled duration, partial below it, absent at zero. */
export function attendanceStatusFor(
  seconds: number,
  scheduledSeconds: number,
  thresholdPercent = ATTENDANCE_THRESHOLD_PERCENT,
): Extract<AttendanceStatus, "present" | "partial" | "absent"> {
  if (seconds <= 0) return "absent";
  return seconds * 100 >= scheduledSeconds * thresholdPercent ? "present" : "partial";
}
