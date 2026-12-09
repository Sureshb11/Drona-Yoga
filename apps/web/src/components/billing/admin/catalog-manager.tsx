"use client";

import {
  ENTITLEMENT_KEYS,
  type AdminAddon,
  type AdminPlan,
  type EntitlementKey,
} from "@repo/contracts";
import { Package, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { selectClass } from "@/components/batches/batch-directory";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";

export const ENTITLEMENT_LABEL: Record<EntitlementKey, string> = {
  "live.base": "Live classes",
  "classroom.interactive": "Interactive classroom",
  "classroom.premium": "Premium classroom",
  "recordings.access": "Recorded class access",
  "coaching.additional": "Additional coaching",
};

const DURATIONS = [1, 3, 6, 12];

type Kind = "plan" | "addon";
type Row = AdminPlan | AdminAddon;

/** "1499" or "1,499.50" → 149900 paise; null when it isn't a valid amount. */
function rupeesToPaise(value: string): number | null {
  const clean = value.replace(/[,\s₹]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

const paiseToRupees = (paise: number) => String(paise / 100);

interface FormState {
  code: string;
  name: string;
  description: string;
  price: string;
  durationMonths: string;
  entitlements: EntitlementKey[];
  entitlement: EntitlementKey;
  features: string;
  highlighted: boolean;
  sortOrder: string;
  active: boolean;
  reason: string;
}

function initialForm(kind: Kind, row: Row | null): FormState {
  const plan = kind === "plan" ? (row as AdminPlan | null) : null;
  const addon = kind === "addon" ? (row as AdminAddon | null) : null;
  return {
    code: row?.code ?? "",
    name: row?.name ?? "",
    description: row?.description ?? "",
    price: row ? paiseToRupees(plan ? plan.pricePaise : addon!.monthlyPricePaise) : "",
    durationMonths: String(plan?.durationMonths ?? 1),
    entitlements: plan?.entitlements ?? ["live.base"],
    entitlement: addon?.entitlement ?? "classroom.interactive",
    features: plan?.features.join("\n") ?? "",
    highlighted: plan?.highlighted ?? false,
    sortOrder: String(row?.sortOrder ?? 0),
    active: row?.active ?? true,
    reason: "",
  };
}

function CatalogForm({
  kind,
  row,
  onDone,
}: {
  kind: Kind;
  row: Row | null;
  onDone: (saved: Row) => void;
}) {
  const [form, setForm] = useState(() => initialForm(kind, row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const price = rupeesToPaise(form.price);
    if (price === null) {
      setErrors({ price: "Enter an amount in rupees, e.g. 1499" });
      return;
    }
    setBusy(true);
    setErrors({});
    setMessage(null);
    const common = {
      name: form.name,
      description: form.description,
      sortOrder: Number(form.sortOrder) || 0,
      active: form.active,
    };
    const reason = form.reason.trim() ? { reason: form.reason.trim() } : {};
    try {
      let saved: Row;
      if (kind === "plan") {
        const fields = {
          ...common,
          pricePaise: price,
          durationMonths: Number(form.durationMonths),
          entitlements: form.entitlements,
          features: form.features
            .split("\n")
            .map((f) => f.trim())
            .filter(Boolean),
          highlighted: form.highlighted,
        };
        saved = row
          ? await api.adminBilling.updatePlan(row.id, { ...fields, ...reason })
          : await api.adminBilling.createPlan({ code: form.code, ...fields });
      } else {
        const fields = { ...common, monthlyPricePaise: price };
        saved = row
          ? await api.adminBilling.updateAddon(row.id, { ...fields, ...reason })
          : await api.adminBilling.createAddon({
              code: form.code,
              entitlement: form.entitlement as Exclude<EntitlementKey, "live.base">,
              ...fields,
            });
      }
      onDone(saved);
    } catch (e) {
      const failure = toFormFailure(e);
      setErrors({
        ...failure.fieldErrors,
        ...(failure.fieldErrors.pricePaise || failure.fieldErrors.monthlyPricePaise
          ? { price: failure.fieldErrors.pricePaise ?? failure.fieldErrors.monthlyPricePaise! }
          : {}),
      });
      setMessage(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, key: string, input: React.ReactNode, hint?: string) => (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {input}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      {errors[key] && <span className="text-xs font-normal text-destructive">{errors[key]}</span>}
    </label>
  );

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 px-4 pb-6">
      {!row &&
        field(
          "Code",
          "code",
          <Input
            value={form.code}
            onChange={(e) => set("code", e.target.value)}
            placeholder={kind === "plan" ? "annual" : "coaching"}
            required
          />,
          "Lowercase letters, digits and underscores. Can't be changed later.",
        )}
      {field(
        "Name",
        "name",
        <Input value={form.name} onChange={(e) => set("name", e.target.value)} required />,
      )}
      {field(
        "Description",
        "description",
        <Textarea
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          rows={3}
        />,
      )}
      {field(
        kind === "plan" ? "Price for the whole term (₹)" : "Price per month (₹)",
        "price",
        <Input
          inputMode="decimal"
          value={form.price}
          onChange={(e) => set("price", e.target.value)}
          required
        />,
        row
          ? "A new price applies to new purchases only. Students keep what they paid."
          : kind === "addon"
            ? "Bought alone, an add-on is pro-rated to the days left on the student's plan."
            : undefined,
      )}
      {kind === "plan" && (
        <>
          {field(
            "Duration",
            "durationMonths",
            <select
              className={selectClass}
              value={form.durationMonths}
              onChange={(e) => set("durationMonths", e.target.value)}
            >
              {[...new Set([...DURATIONS, Number(form.durationMonths)])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m === 1 ? "1 month" : `${m} months`}
                    {m === 1
                      ? " (Monthly)"
                      : m === 3
                        ? " (Quarterly)"
                        : m === 6
                          ? " (Half-yearly)"
                          : m === 12
                            ? " (Annual)"
                            : ""}
                  </option>
                ))}
            </select>,
          )}
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 font-medium">Included</legend>
            {ENTITLEMENT_KEYS.map((key) => (
              <label key={key} className="flex items-center gap-2">
                <Checkbox
                  checked={form.entitlements.includes(key)}
                  disabled={key === "live.base"}
                  onCheckedChange={(v) =>
                    set(
                      "entitlements",
                      v === true
                        ? [...form.entitlements, key]
                        : form.entitlements.filter((k) => k !== key),
                    )
                  }
                />
                {ENTITLEMENT_LABEL[key]}
              </label>
            ))}
            {errors.entitlements && (
              <span className="text-xs text-destructive">{errors.entitlements}</span>
            )}
          </fieldset>
          {field(
            "Features shown to students",
            "features",
            <Textarea
              value={form.features}
              onChange={(e) => set("features", e.target.value)}
              rows={4}
            />,
            "One per line, up to 10.",
          )}
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Highlight as most popular
            <Switch checked={form.highlighted} onCheckedChange={(v) => set("highlighted", v)} />
          </label>
        </>
      )}
      {kind === "addon" &&
        !row &&
        field(
          "Grants",
          "entitlement",
          <select
            className={selectClass}
            value={form.entitlement}
            onChange={(e) => set("entitlement", e.target.value as EntitlementKey)}
          >
            {ENTITLEMENT_KEYS.filter((k) => k !== "live.base").map((k) => (
              <option key={k} value={k}>
                {ENTITLEMENT_LABEL[k]}
              </option>
            ))}
          </select>,
          "Can't be changed later.",
        )}
      {field(
        "Display order",
        "sortOrder",
        <Input
          type="number"
          min={0}
          max={1000}
          value={form.sortOrder}
          onChange={(e) => set("sortOrder", e.target.value)}
        />,
      )}
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        On sale
        <Switch checked={form.active} onCheckedChange={(v) => set("active", v)} />
      </label>
      {row &&
        field(
          "Reason for the change",
          "reason",
          <Input
            value={form.reason}
            onChange={(e) => set("reason", e.target.value)}
            placeholder="e.g. New season pricing"
          />,
          "Recorded in the audit log.",
        )}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" disabled={busy} className="self-start">
        {row ? "Save changes" : kind === "plan" ? "Create plan" : "Create add-on"}
      </Button>
    </form>
  );
}

/**
 * Admin catalogue for base plans or add-ons: list with current holders, create, edit prices and
 * terms, and switch on or off sale. Every change goes through the API and is audit logged.
 */
export function CatalogManager({ kind }: { kind: Kind }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const noun = kind === "plan" ? "plan" : "add-on";

  const load = useCallback(() => {
    (kind === "plan" ? api.adminBilling.plans() : api.adminBilling.addons())
      .then(setRows)
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, [kind]);
  useEffect(() => {
    load();
  }, [load]);

  async function toggle(row: Row) {
    try {
      if (kind === "plan") await api.adminBilling.updatePlan(row.id, { active: !row.active });
      else await api.adminBilling.updateAddon(row.id, { active: !row.active });
      load();
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" /> New {noun}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!rows && !error && <Skeleton className="h-64 w-full" />}
      {rows?.length === 0 && (
        <EmptyState
          icon={Package}
          title={`No ${noun}s yet`}
          description={`Create the first ${noun}.`}
        />
      )}
      {rows && rows.length > 0 && (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">
                {kind === "plan" ? "Membership plans" : "Add-ons"}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Name</TableHead>
                  <TableHead>{kind === "plan" ? "Term and access" : "Grants"}</TableHead>
                  <TableHead className="text-right">
                    {kind === "plan" ? "Price" : "Per month"}
                  </TableHead>
                  <TableHead className="text-right">Current holders</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const plan = kind === "plan" ? (row as AdminPlan) : null;
                  const addon = kind === "addon" ? (row as AdminAddon) : null;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="pl-6">
                        <p className="font-medium">{row.name}</p>
                        <p className="font-mono text-xs text-muted-foreground">{row.code}</p>
                      </TableCell>
                      <TableCell className="text-sm">
                        {plan
                          ? `${plan.durationMonths === 1 ? "1 month" : `${plan.durationMonths} months`} · ${plan.entitlements.map((e) => ENTITLEMENT_LABEL[e]).join(", ")}`
                          : ENTITLEMENT_LABEL[addon!.entitlement]}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatMoney(
                          plan ? plan.pricePaise : addon!.monthlyPricePaise,
                          row.currency,
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.activeCount}</TableCell>
                      <TableCell>
                        <StatusBadge status={row.active ? "active" : "archived"} />
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setEditing(row)}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void toggle(row)}>
                            {row.active ? "Take off sale" : "Put on sale"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {editing === "new" ? `New ${noun}` : `Edit ${editing?.name ?? noun}`}
            </SheetTitle>
            <SheetDescription>
              Prices are in rupees and include applicable taxes. Changes are audit logged.
            </SheetDescription>
          </SheetHeader>
          {editing !== null && (
            <CatalogForm
              key={editing === "new" ? "new" : editing.id}
              kind={kind}
              row={editing === "new" ? null : editing}
              onDone={() => {
                setEditing(null);
                load();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
