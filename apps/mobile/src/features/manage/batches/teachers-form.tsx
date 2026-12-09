import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  MultiSelectField,
  Notice,
  Screen,
  SelectField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useApiQuery } from "@/lib/use-api-query";

const MAX_ASSISTANTS = 5;

/** The batch's teachers: one main teacher and up to five assistants (admins only). */
export function TeachersForm({ batchId }: { batchId: string }) {
  const load = useCallback(async () => {
    const [batch, teachers] = await Promise.all([
      api.batches.get(batchId),
      api.admin.listUsers({ role: "instructor", status: "active", limit: 100 }),
    ]);
    return { batch, teachers: teachers.data };
  }, [batchId]);
  const { data, error, reload } = useApiQuery(load);
  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading teachers" />;
  if (data.teachers.length === 0)
    return (
      <EmptyState
        icon="person-add-outline"
        title="No teachers yet"
        description="Invite a teacher first, then add them here."
        action={
          <Button label="Invite teacher" onPress={() => router.push("/manage/people/invite")} />
        }
      />
    );
  return (
    <Form
      batchId={batchId}
      teachers={data.teachers.map((t) => ({ value: t.id, label: t.name, description: t.email }))}
      initialPrimary={data.batch.primaryInstructor?.id ?? null}
      initialAssistants={data.batch.assistantInstructors.map((a) => a.id)}
    />
  );
}

function Form({
  batchId,
  teachers,
  initialPrimary,
  initialAssistants,
}: {
  batchId: string;
  teachers: { value: string; label: string; description: string }[];
  initialPrimary: string | null;
  initialAssistants: string[];
}) {
  const [primary, setPrimary] = useState<string | null>(initialPrimary);
  const [assistants, setAssistants] = useState<string[]>(initialAssistants);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooMany = assistants.length > MAX_ASSISTANTS;

  async function save() {
    if (!primary) return;
    setBusy(true);
    setError(null);
    try {
      await api.batches.setInstructors(batchId, {
        primaryInstructorId: primary,
        assistantInstructorIds: assistants.filter((a) => a !== primary),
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
        <SelectField
          label="Main teacher"
          value={primary}
          options={teachers}
          onChange={(id) => {
            setPrimary(id);
            setAssistants((list) => list.filter((a) => a !== id));
          }}
          placeholder="Choose a teacher"
          testID="teachers-primary"
        />
        <MultiSelectField
          label="Assistants"
          values={assistants}
          options={teachers.filter((t) => t.value !== primary)}
          onChange={setAssistants}
          hint={`Up to ${MAX_ASSISTANTS}`}
          error={tooMany ? `Choose at most ${MAX_ASSISTANTS} assistants` : undefined}
          testID="teachers-assistants"
        />
      </Card>
      {error ? <Notice tone="danger" title={error} /> : null}
      <Button
        label="Save teachers"
        size="lg"
        fullWidth
        disabled={!primary || tooMany}
        loading={busy}
        onPress={() => void save()}
        testID="teachers-save"
      />
    </Screen>
  );
}
