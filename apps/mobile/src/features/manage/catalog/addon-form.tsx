import type { AdminAddon, EntitlementKey } from "@repo/contracts";
import { ENTITLEMENT_KEYS } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  MoneyField,
  Notice,
  Screen,
  SelectField,
  SwitchRow,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useApiQuery } from "@/lib/use-api-query";
import { ENTITLEMENT_LABEL } from "../labels";

const CODE = /^[a-z][a-z0-9_]{1,39}$/;
type AddonEntitlement = Exclude<EntitlementKey, "live.base">;
const ADDON_ENTITLEMENTS = ENTITLEMENT_KEYS.filter((k): k is AddonEntitlement => k !== "live.base");

/** Loads the add-on to edit (or none for a new one), then shows the form. */
export function AddonEditor({ addonId }: { addonId?: string }) {
  const { data, error, reload } = useApiQuery(
    useCallback(
      async () =>
        addonId ? ((await api.adminBilling.addons()).find((a) => a.id === addonId) ?? null) : null,
      [addonId],
    ),
  );
  if (error && data === undefined)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (data === undefined) return <LoadingState label="Loading add-on" />;
  return <AddonForm addon={data ?? undefined} />;
}

/**
 * An add-on: one extra on top of a plan, priced per month and pro-rated by the server to the
 * plan's remaining days. Its code and what it unlocks can't change once created.
 */
function AddonForm({ addon }: { addon?: AdminAddon }) {
  const [code, setCode] = useState(addon?.code ?? "");
  const [entitlement, setEntitlement] = useState<AddonEntitlement | null>(
    (addon?.entitlement as AddonEntitlement | undefined) ?? null,
  );
  const [name, setName] = useState(addon?.name ?? "");
  const [description, setDescription] = useState(addon?.description ?? "");
  const [price, setPrice] = useState<number | null>(addon?.monthlyPricePaise ?? null);
  const [active, setActive] = useState(addon?.active ?? true);
  const [sortOrder, setSortOrder] = useState(String(addon?.sortOrder ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready =
    name.trim().length >= 2 &&
    price !== null &&
    price >= 100 &&
    /^\d+$/.test(sortOrder) &&
    (addon || (CODE.test(code) && entitlement));

  async function save() {
    if (price === null) return;
    setBusy(true);
    setError(null);
    const fields = {
      name: name.trim(),
      description: description.trim(),
      monthlyPricePaise: price,
      sortOrder: Number(sortOrder),
      active,
    };
    try {
      if (addon) await api.adminBilling.updateAddon(addon.id, fields);
      else if (entitlement)
        await api.adminBilling.createAddon({ code: code.trim(), entitlement, ...fields });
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
        {addon ? null : (
          <>
            <TextField
              label="Code"
              value={code}
              onChangeText={(t) => setCode(t.toLowerCase())}
              autoCapitalize="none"
              autoCorrect={false}
              hint="Permanent id, like premium_classroom"
              error={code && !CODE.test(code) ? "Lowercase letters, digits and _" : undefined}
              testID="addon-code"
            />
            <SelectField
              label="Unlocks"
              value={entitlement}
              options={ADDON_ENTITLEMENTS.map((k) => ({ value: k, label: ENTITLEMENT_LABEL[k] }))}
              onChange={setEntitlement}
              placeholder="Choose what it adds"
              testID="addon-entitlement"
            />
          </>
        )}
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          maxLength={60}
          testID="addon-name"
        />
        <TextField
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={400}
        />
        <MoneyField
          label="Price per month"
          paise={price}
          onChange={setPrice}
          hint="In rupees, GST included; pro-rated to the plan's remaining days"
          testID="addon-price"
        />
        <SwitchRow label="On sale" value={active} onChange={setActive} />
        <TextField
          label="Order"
          value={sortOrder}
          onChangeText={setSortOrder}
          keyboardType="number-pad"
          hint="Lower numbers come first"
        />
      </Card>
      {error ? <Notice tone="danger" title={error} /> : null}
      <Button
        label={addon ? "Save add-on" : "Create add-on"}
        size="lg"
        fullWidth
        disabled={!ready}
        loading={busy}
        onPress={() => void save()}
        testID="addon-save"
      />
    </Screen>
  );
}
