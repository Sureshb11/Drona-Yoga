"use client";

import {
  PAYMENT_STATUSES,
  type AdminPayment,
  type AdminPaymentDetail,
  type PaymentStatus,
} from "@repo/contracts";
import { AlertTriangle, IndianRupee, Search } from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";

function PaymentDetailSheet({
  paymentId,
  onClose,
}: {
  paymentId: string | null;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<AdminPaymentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!paymentId) return;
    let live = true;
    api.adminBilling
      .payment(paymentId)
      .then((d) => live && setDetail(d))
      .catch((e: unknown) => live && setError(toFormFailure(e).message));
    return () => {
      live = false;
      setDetail(null);
      setError(null);
    };
  }, [paymentId]);

  return (
    <Sheet open={paymentId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{detail?.receiptNumber ?? "Payment"}</SheetTitle>
          <SheetDescription>
            Status comes only from verified Razorpay responses and webhooks.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-4 pb-6 text-sm">
          {error && <p className="text-destructive">{error}</p>}
          {!detail && !error && <Skeleton className="h-64 w-full" />}
          {detail && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={detail.status} />
                <span className="font-semibold tabular-nums">
                  {formatMoney(detail.amountPaise, detail.currency)}
                </span>
                {detail.refundedPaise > 0 && (
                  <span className="text-muted-foreground">
                    ({formatMoney(detail.refundedPaise, detail.currency)} refunded)
                  </span>
                )}
              </div>
              {detail.reviewReason && (
                <p className="flex gap-2 rounded-lg bg-warning/10 p-3 text-warning">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {detail.reviewReason} Refunds are made in the Razorpay dashboard; the refund
                  webhook updates this payment.
                </p>
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-muted-foreground">Student</dt>
                <dd>
                  {detail.student.name} ({detail.student.email})
                </dd>
                <dt className="text-muted-foreground">Created</dt>
                <dd>{formatDateTime(detail.createdAt)}</dd>
                <dt className="text-muted-foreground">Captured</dt>
                <dd>{detail.capturedAt ? formatDateTime(detail.capturedAt) : "Not captured"}</dd>
                <dt className="text-muted-foreground">Method</dt>
                <dd>{detail.method ? humanize(detail.method) : "None"}</dd>
                <dt className="text-muted-foreground">Razorpay order</dt>
                <dd className="font-mono text-xs break-all">{detail.providerOrderId}</dd>
                <dt className="text-muted-foreground">Razorpay payment</dt>
                <dd className="font-mono text-xs break-all">
                  {detail.providerPaymentId ?? "None"}
                </dd>
                {detail.failureReason && (
                  <>
                    <dt className="text-muted-foreground">Reason</dt>
                    <dd>{detail.failureReason}</dd>
                  </>
                )}
              </dl>
              <section>
                <h3 className="mb-2 font-medium">Bought</h3>
                <ul className="flex flex-col gap-1">
                  {detail.lines.map((l) => (
                    <li key={l.refId} className="flex justify-between gap-4">
                      <span>
                        {l.name} <span className="text-muted-foreground">({l.detail})</span>
                      </span>
                      <span className="tabular-nums">
                        {formatMoney(l.amountPaise, detail.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="mb-2 font-medium">Access periods</h3>
                <ul className="flex flex-col gap-1">
                  {detail.items.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {i.name}: {formatDate(i.startsAt)} to {formatDate(i.endsAt)}
                      </span>
                      <StatusBadge status={i.status} />
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="mb-2 font-medium">Webhook events</h3>
                {detail.events.length === 0 ? (
                  <p className="text-muted-foreground">None received yet.</p>
                ) : (
                  <ol className="flex flex-col gap-1">
                    {detail.events.map((e) => (
                      <li key={e.id} className="flex flex-wrap justify-between gap-2">
                        <span className="font-mono text-xs">{e.eventType}</span>
                        <span className="text-muted-foreground">
                          {humanize(e.status)} · {formatDateTime(e.receivedAt)}
                        </span>
                        {e.error && (
                          <span className="w-full text-xs text-muted-foreground">{e.error}</span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** /admin/payments: every payment with filters, paging and a detail panel. */
export function PaymentsAdmin({ initialReview = false }: { initialReview?: boolean }) {
  const [rows, setRows] = useState<AdminPayment[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [review, setReview] = useState(initialReview);
  const [open, setOpen] = useState<string | null>(null);

  const fetchPage = useCallback(
    (more?: string) =>
      api.adminBilling.payments({
        q: query || undefined,
        status: status || undefined,
        needsReview: review ? "true" : undefined,
        limit: 25,
        cursor: more,
      }),
    [query, status, review],
  );
  useEffect(() => {
    let live = true;
    fetchPage()
      .then((page) => {
        if (!live) return;
        setRows(page.data);
        setCursor(page.page.nextCursor);
        setError(null);
      })
      .catch((e: unknown) => live && setError(toFormFailure(e).message));
    return () => {
      live = false;
    };
  }, [fetchPage]);

  function loadMore(more: string) {
    fetchPage(more)
      .then((page) => {
        setRows((current) => [...(current ?? []), ...page.data]);
        setCursor(page.page.nextCursor);
      })
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q.trim());
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Search
          <span className="flex gap-2">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, email, receipt or Razorpay id"
              className="w-72"
            />
            <Button type="submit" variant="outline" size="icon" aria-label="Search">
              <Search aria-hidden="true" />
            </Button>
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Status
          <select
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value as PaymentStatus | "")}
          >
            <option value="">All statuses</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm font-medium">
          <Checkbox checked={review} onCheckedChange={(v) => setReview(v === true)} />
          Needs review only
        </label>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!rows && !error && <Skeleton className="h-64 w-full" />}
      {rows?.length === 0 && (
        <EmptyState
          icon={IndianRupee}
          title="No payments found"
          description="Try another search or filter."
        />
      )}
      {rows && rows.length > 0 && (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">Payments, newest first</caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Receipt</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6">
                    <span className="sr-only">Details</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="pl-6 font-mono text-xs">{p.receiptNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(p.createdAt)}</TableCell>
                    <TableCell>
                      <p className="font-medium">{p.student.name}</p>
                      <p className="text-xs text-muted-foreground">{p.student.email}</p>
                    </TableCell>
                    <TableCell className="text-sm">
                      {p.lines.map((l) => l.name).join(", ")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className="font-medium">{formatMoney(p.amountPaise, p.currency)}</span>
                      {p.refundedPaise > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {formatMoney(p.refundedPaise, p.currency)} refunded
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={p.status} />
                        {p.reviewReason && (
                          <StatusBadge
                            status="needs_review"
                            className="bg-warning/10 text-warning"
                          />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      <Button variant="ghost" size="sm" onClick={() => setOpen(p.id)}>
                        Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      {cursor && (
        <Button variant="outline" className="self-center" onClick={() => loadMore(cursor)}>
          Load more
        </Button>
      )}
      <PaymentDetailSheet paymentId={open} onClose={() => setOpen(null)} />
    </div>
  );
}
