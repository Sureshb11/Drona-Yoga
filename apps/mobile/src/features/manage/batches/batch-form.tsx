import type {
  BatchStatus,
  BatchSummary,
  ClassroomMode,
  ExperienceLevel,
  PostingMode,
  UpdateBatchRequest,
} from "@repo/contracts";
import { CLASSROOM_MODES, EXPERIENCE_LEVELS, POSTING_MODES } from "@repo/contracts";
import { router } from "expo-router";
import { useState } from "react";
import {
  Button,
  Card,
  Chips,
  DateField,
  Notice,
  Screen,
  SelectField,
  TextField,
} from "@/components/ui";
import { MODE_LABEL } from "@/features/classes/mode";
import { api } from "@/lib/api";
import type { IsoDate } from "@/lib/calendar";
import { describeError } from "@/lib/errors";
import { BATCH_STATUS_LABEL, LEVEL_LABEL, POSTING_LABEL } from "../labels";

type LevelChoice = ExperienceLevel | "any";

/**
 * Creates a batch, or edits one. Admins change everything; a batch's teachers only the
 * description and who may post (the server enforces the same split).
 */
export function BatchForm({ batch }: { batch?: BatchSummary }) {
  const teacherOnly = batch?.viewerRole === "instructor";
  const [name, setName] = useState(batch?.name ?? "");
  const [description, setDescription] = useState(batch?.description ?? "");
  const [level, setLevel] = useState<LevelChoice>(batch?.level ?? "any");
  const [capacity, setCapacity] = useState(String(batch?.capacity ?? 20));
  const [mode, setMode] = useState<ClassroomMode>(batch?.defaultMode ?? "regular");
  const [posting, setPosting] = useState<PostingMode>(batch?.postingMode ?? "everyone");
  const [startsOn, setStartsOn] = useState<IsoDate | null>(batch?.startsOn ?? null);
  const [timeZone, setTimeZone] = useState(batch?.timeZone ?? "Asia/Kolkata");
  const [status, setStatus] = useState<BatchStatus>(batch?.status ?? "active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seats = Number(capacity);
  const capacityError =
    capacity.trim() && (!Number.isInteger(seats) || seats < 1 || seats > 500)
      ? "A whole number from 1 to 500"
      : undefined;
  const ready =
    teacherOnly || (name.trim().length >= 2 && !capacityError && capacity.trim() !== "");

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (!batch) {
        const created = await api.batches.create({
          name: name.trim(),
          description: description.trim(),
          level: level === "any" ? null : level,
          capacity: seats,
          defaultMode: mode,
          postingMode: posting,
          startsOn,
          timeZone: timeZone.trim(),
          status: status === "archived" ? "draft" : status,
        });
        router.replace({ pathname: "/manage/batches/[batchId]", params: { batchId: created.id } });
        return;
      }
      const body: UpdateBatchRequest = teacherOnly
        ? { description: description.trim(), postingMode: posting }
        : {
            name: name.trim(),
            description: description.trim(),
            level: level === "any" ? null : level,
            capacity: seats,
            defaultMode: mode,
            postingMode: posting,
            startsOn,
            timeZone: timeZone.trim(),
            status,
          };
      await api.batches.update(batch.id, body);
      router.back();
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {teacherOnly ? (
        <Notice
          tone="info"
          title="As this batch's teacher you can change its description and who may post."
        />
      ) : null}
      <Card>
        {teacherOnly ? null : (
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={80}
            testID="batch-name"
          />
        )}
        <TextField
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={1000}
          placeholder="What students can expect"
          testID="batch-description"
        />
        <SelectField
          label="Who can post in the group"
          value={posting}
          options={POSTING_MODES.map((p) => ({ value: p, label: POSTING_LABEL[p] }))}
          onChange={setPosting}
        />
      </Card>
      {teacherOnly ? null : (
        <Card>
          <TextField
            label="Seats"
            value={capacity}
            onChangeText={setCapacity}
            keyboardType="number-pad"
            error={capacityError}
            hint="Can't go below the students already in it"
            testID="batch-capacity"
          />
          <SelectField
            label="Level"
            value={level}
            options={[
              { value: "any" as const, label: "Any level" },
              ...EXPERIENCE_LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] })),
            ]}
            onChange={setLevel}
          />
          <SelectField
            label="Classroom"
            value={mode}
            options={CLASSROOM_MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
            onChange={setMode}
            hint="Interactive and Premium need the matching add-on"
          />
          <DateField
            label="Starts on"
            value={startsOn}
            onChange={setStartsOn}
            clearable
            placeholder="Not set"
          />
          <TextField
            label="Time zone"
            value={timeZone}
            onChangeText={setTimeZone}
            autoCapitalize="none"
            autoCorrect={false}
            hint="Schedules run in this zone, for example Asia/Kolkata"
          />
          <Chips
            label="Status"
            options={(batch
              ? (["draft", "active", "archived"] as const)
              : (["draft", "active"] as const)
            ).map((s) => ({ value: s, label: BATCH_STATUS_LABEL[s] }))}
            value={status}
            onChange={(v) => setStatus(v as BatchStatus)}
            testID="batch-status"
          />
        </Card>
      )}
      {error ? <Notice tone="danger" title={error} testID="batch-error" /> : null}
      <Button
        label={batch ? "Save changes" : "Create batch"}
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void save()}
        testID="batch-save"
      />
    </Screen>
  );
}
