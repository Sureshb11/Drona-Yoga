"use client";

import type { PaymentDetail, Receipt } from "@repo/contracts";
import { ArrowLeft, CheckCircle2, Clock, Printer, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";

const POLL_MS = 3_000;
const POLL_TRIES = 40;

/** A printable receipt for a captured payment, as the server issued it. */
export function ReceiptView({ receipt }: { receipt: Receipt }) {
  return (
    <Card className="gap-6 p-8 print:border-0 print:shadow-none" aria-label="Payment receipt">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-heading text-2xl font-medium">{receipt.issuer}</p>
          <p className="text-sm text-muted-foreground">Payment receipt</p>
        </div>
        <dl className="text-right text-sm">
          <dt className="text-muted-foreground">Receipt number</dt>
          <dd className="font-mono">{receipt.receiptNumber}</dd>
          <dt className="mt-2 text-muted-foreground">Paid on</dt>
          <dd>{formatDateTime(receipt.issuedAt)}</dd>
        </dl>
      </div>
      <div className="text-sm">
        <p className="text-muted-foreground">Billed to</p>
        <p className="font-medium">{receipt.billedTo.name}</p>
        <p>{receipt.billedTo.email}</p>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">Items paid for</caption>
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="py-2 font-normal">
              Item
            </th>
            <th scope="col" className="py-2 text-right font-normal">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((l) => (
            <tr key={l.refId} className="border-b">
              <td className="py-2">
                {l.name} <span className="text-muted-foreground">({l.detail})</span>
              </td>
              <td className="py-2 text-right tabular-nums">
                {formatMoney(l.amountPaise, receipt.currency)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="py-2 text-left">
              Total paid
            </th>
            <td className="py-2 text-right font-semibold tabular-nums">
              {formatMoney(receipt.totalPaise, receipt.currency)}
            </td>
          </tr>
          {receipt.refundedPaise > 0 && (
            <tr>
              <th scope="row" className="py-1 text-left font-normal text-muted-foreground">
                Refunded
              </th>
              <td className="py-1 text-right tabular-nums">
                {formatMoney(receipt.refundedPaise, receipt.currency)}
              </td>
            </tr>
          )}
        </tfoot>
      </table>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Payment method</dt>
          <dd>{receipt.method ? humanize(receipt.method) : "Razorpay"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Razorpay payment id</dt>
          <dd className="font-mono text-xs">{receipt.providerPaymentId ?? "None"}</dd>
        </div>
        {receipt.periods.map((p) => (
          <div key={`${p.name}-${p.startsAt}`}>
            <dt className="text-muted-foreground">{p.name}</dt>
            <dd>
              {formatDate(p.startsAt)} to {formatDate(p.endsAt)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">{receipt.taxNote}</p>
    </Card>
  );
}

/**
 * /student/payments/{id}: the server's view of one payment. While Razorpay hasn't confirmed it,
 * the page re-checks every few seconds; it never shows success before the server does.
 */
export function PaymentStatusView({ paymentId }: { paymentId: string }) {
  const [payment, setPayment] = useState<PaymentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    api.billing
      .payment(paymentId)
      .then((p) => live && setPayment(p))
      .catch((e: unknown) => live && setError(toFormFailure(e).message));
    return () => {
      live = false;
    };
  }, [paymentId, tries]);

  useEffect(() => {
    if (payment?.status !== "pending" || tries >= POLL_TRIES) return;
    const timer = setTimeout(() => setTries((n) => n + 1), POLL_MS);
    return () => clearTimeout(timer);
  }, [payment, tries]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!payment) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/student/payments"
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground print:hidden"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Payment history
      </Link>
      <div
        className="flex flex-wrap items-center justify-between gap-3 print:hidden"
        aria-live="polite"
      >
        <div className="flex items-center gap-3">
          {payment.status === "captured" ? (
            <CheckCircle2 aria-hidden="true" className="size-6 text-success" />
          ) : payment.status === "pending" ? (
            <Clock aria-hidden="true" className="size-6 text-warning" />
          ) : (
            <XCircle aria-hidden="true" className="size-6 text-destructive" />
          )}
          <div>
            <p className="font-heading text-xl font-medium">
              {payment.status === "captured"
                ? "Payment confirmed"
                : payment.status === "pending"
                  ? "Waiting for confirmation"
                  : payment.status === "refunded"
                    ? "Payment refunded"
                    : payment.status === "cancelled"
                      ? "Payment not completed"
                      : "Payment failed"}
            </p>
            <p className="text-sm text-muted-foreground">
              {payment.receiptNumber} · {formatMoney(payment.amountPaise, payment.currency)}
            </p>
          </div>
          <StatusBadge status={payment.status} />
        </div>
        {payment.receipt && (
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden="true" /> Print or save as PDF
          </Button>
        )}
      </div>
      {payment.status === "pending" && (
        <p className="text-sm text-muted-foreground print:hidden">
          {tries < POLL_TRIES
            ? "We're confirming your payment with Razorpay. This usually takes a few seconds."
            : "Razorpay hasn't confirmed this payment yet. You can leave this page: your membership activates as soon as it does, and you'll see it here."}
        </p>
      )}
      {(payment.status === "failed" || payment.status === "cancelled") && (
        <div className="flex flex-col gap-3 print:hidden">
          <p className="text-sm text-muted-foreground">
            {payment.failureReason ?? "The payment didn't go through."} No access was added. If
            money left your account, Razorpay refunds or confirms it automatically.
          </p>
          <Button asChild className="self-start">
            <Link href="/student/plans">Try again</Link>
          </Button>
        </div>
      )}
      {payment.receipt && <ReceiptView receipt={payment.receipt} />}
    </div>
  );
}
