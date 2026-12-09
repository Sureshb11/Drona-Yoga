import type { ClassroomMode } from "@repo/contracts";
import { CLASSROOM_MODES } from "@repo/contracts";
import { router } from "expo-router";
import { useState } from "react";
import {
  AppText,
  Button,
  Card,
  Chips,
  DateField,
  Notice,
  Screen,
  SelectField,
  TimeField,
} from "@/components/ui";
import { MODE_LABEL } from "@/features/classes/mode";
import { api } from "@/lib/api";
import { type IsoDate, toIsoDate } from "@/lib/calendar";
import { describeError } from "@/lib/errors";
import { formatClock, formatWeekdays } from "@/lib/format";
import { WEEKDAY_OPTIONS } from "../labels";

const DURATIONS = [30, 45, 60, 75, 90, 120].map((m) => ({ value: m, label: `${m} min` }));

/**
 * Adds a weekly rule to a batch: days, start time, length and classroom. The server creates the
 * classes for the next four weeks, in the batch's time zone, and keeps generating them.
 */
export function ScheduleForm({ batchId }: { batchId: string }) {
  const today = toIsoDate(new Date());
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState<string | null>("06:30");
  const [duration, setDuration] = useState(60);
  const [mode, setMode] = useState<ClassroomMode>("regular");
  const [from, setFrom] = useState<IsoDate | null>(today);
  const [until, setUntil] = useState<IsoDate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = weekdays.length > 0 && !!startTime && !!from && (!until || until >= from);

  async function save() {
    if (!startTime || !from) return;
    setBusy(true);
    setError(null);
    try {
      await api.batches.createSchedule(batchId, {
        weekdays,
        startTime,
        durationMinutes: duration,
        mode,
        validFrom: from,
        validUntil: until,
      });
      router.back();
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card>
        <Chips
          label="Days"
          multiple
          options={WEEKDAY_OPTIONS}
          value={weekdays}
          onChange={(v) => setWeekdays(v as number[])}
          testID="schedule-day"
        />
        <TimeField
          label="Starts at"
          value={startTime}
          onChange={setStartTime}
          testID="schedule-time"
        />
        <SelectField
          label="Length"
          value={duration}
          options={DURATIONS}
          onChange={setDuration}
          testID="schedule-length"
        />
        <SelectField
          label="Classroom"
          value={mode}
          options={CLASSROOM_MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
          onChange={setMode}
        />
      </Card>
      <Card>
        <DateField
          label="From"
          value={from}
          onChange={setFrom}
          min={today}
          testID="schedule-from"
        />
        <DateField
          label="Until"
          value={until}
          onChange={setUntil}
          min={from ?? today}
          clearable
          placeholder="No end date"
          testID="schedule-until"
        />
      </Card>
      {ready && startTime ? (
        <AppText tone="muted" testID="schedule-summary">
          {formatWeekdays(weekdays)} at {formatClock(startTime)} for {duration} minutes.
        </AppText>
      ) : null}
      {error ? <Notice tone="danger" title={error} testID="schedule-error" /> : null}
      <Button
        label="Add to schedule"
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void save()}
        testID="schedule-save"
      />
    </Screen>
  );
}
