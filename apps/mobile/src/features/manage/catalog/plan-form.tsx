import type { AdminPlan, EntitlementKey } from "@repo/contracts";
import { ENTITLEMENT_KEYS } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  Button,
  Card,
  Chips,
  ErrorState,
  LoadingState,
  MoneyField,
  MultiSelectField,
  Notice,
  Screen,
  SwitchRow,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useApiQuery } from "@/lib/use-api-query";
import { ENTITLEMENT_LABEL } from "../labels";

const CODE = /^[a-z][a-z0-9_]{1,39}$/;
const MONTHS = [1, 3, 6, 12];

/** Loads the plan to edit (or none for a new one), then shows the form. */
export function PlanEditor({ planId }: { planId?: string }) {
  const { data, error, reload } = useApiQuery(
    useCallback(
      async () =>
        planId ? ((await api.adminBilling.plans()).find((p) => p.id === planId) ?? null) : null,
      [planId],
    ),
  );
  if (error && data === undefined)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (data === undefined) return <LoadingState label="Loading plan" />;
  return <PlanForm plan={data ?? undefined} />;
}

/**
 * A base plan: name, length, GST-inclusive price and what it unlocks (live classes always).
 * Price and length changes apply to new purchases only; the code can't change.
 */
function PlanForm({ plan }: { plan?: AdminPlan }) {
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [months, setMonths] = useState(plan?.durationMonths ?? 3);
  const [price, setPrice] = useState<number | null>(plan?.pricePaise ?? null);
  const [entitlements, setEntitlements] = useState<EntitlementKey[]>(
    plan?.entitlements ?? ["live.base"],
  );
  const [features, setFeatures] = useState((plan?.features ?? []).join("\n"));
  const [highlighted, setHighlighted] = useState(plan?.highlighted ?? false);
  const [active, setActive] = useState(plan?.active ?? true);
  const [sortOrder, setSortOrder] = useState(String(plan?.sortOrder ?? 0));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const featureList = features
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean);
  const codeError =
    !plan && code && !CODE.test(code)
      ? "Lowercase letters, digits and _, like quarterly"
      : undefined;
  const ready =
    name.trim().length >= 2 &&
    price !== null &&
    price >= 100 &&
    (plan || CODE.test(code)) &&
    featureList.length <= 10 &&
    /^\d+$/.test(sortOrder);

  async function save() {
    if (price === null) return;
    setBusy(true);
    setError(null);
    const fields = {
      name: name.trim(),
      description: description.trim(),
      durationMonths: months,
      pricePaise: price,
      entitlements: entitlements.includes("live.base")
        ? entitlements
        : ["live.base" as const, ...entitlements],
      features: featureList,
      highlighted,
      sortOrder: Number(sortOrder),
      active,
    };
    try {
      if (plan)
        await api.adminBilling.updatePlan(plan.id, {
          ...fields,
          reason: reason.trim() || undefined,
        });
      else await api.adminBilling.createPlan({ code: code.trim(), ...fields });
      router.back();
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {plan && plan.activeCount > 0 ? (
        <Notice
          tone="info"
          title={`${plan.activeCount} student${plan.activeCount === 1 ? " holds" : "s hold"} this plan. Changes apply to new purchases only.`}
        />
      ) : null}
      <Card>
        {plan ? null : (
          <TextField
            label="Code"
            value={code}
            onChangeText={(t) => setCode(t.toLowerCase())}
            autoCapitalize="none"
            autoCorrect={false}
            error={codeError}
            hint="Permanent id, like quarterly"
            testID="plan-code"
          />
        )}
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          maxLength={60}
          testID="plan-name"
        />
        <TextField
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={400}
        />
        <Chips
          label="Length"
          options={[...new Set([...MONTHS, months])]
            .sort((a, b) => a - b)
            .map((m) => ({ value: m, label: `${m} month${m === 1 ? "" : "s"}` }))}
          value={months}
          onChange={(v) => setMonths(v as number)}
          testID="plan-months"
        />
        <MoneyField label="Price" paise={price} onChange={setPrice} testID="plan-price" />
      </Card>
      <Card>
        <MultiSelectField
          label="Includes"
          values={entitlements}
          locked={["live.base"]}
          options={ENTITLEMENT_KEYS.map((k) => ({ value: k, label: ENTITLEMENT_LABEL[k] }))}
          onChange={setEntitlements}
          testID="plan-entitlements"
        />
        <TextField
          label="Selling points"
          value={features}
          onChangeText={setFeatures}
          multiline
          hint="One per line, up to 10. Shown on the plans page"
          error={featureList.length > 10 ? "At most 10 lines" : undefined}
        />
        <SwitchRow
          label="On sale"
          description="Students can buy or be given it"
          value={active}
          onChange={setActive}
        />
        <SwitchRow
          label="Highlight"
          description="Marked as the recommended plan"
          value={highlighted}
          onChange={setHighlighted}
        />
        <TextField
          label="Order"
          value={sortOrder}
          onChangeText={setSortOrder}
          keyboardType="number-pad"
          hint="Lower numbers come first"
        />
        {plan ? (
          <TextField
            label="Reason for the change (optional)"
            value={reason}
            onChangeText={setReason}
          />
        ) : null}
      </Card>
      {error ? <Notice tone="danger" title={error} testID="plan-error" /> : null}
      <Button
        label={plan ? "Save plan" : "Create plan"}
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void save()}
        testID="plan-save"
      />
    </Screen>
  );
}
