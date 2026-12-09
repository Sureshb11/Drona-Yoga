"use client";

import type { PaymentSummary } from "@repo/contracts";
import { Receipt } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { formatDate, formatMoney, humanize } from "@/lib/format";

/** /student/payments: every payment with its status, newest first, linking to receipts. */
export function PaymentHistory() {
  const [payments, setPayments] = useState<PaymentSummary[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.billing
      .payments({ limit: 25 })
      .then((page) => {
        if (!live) return;
        setPayments(page.data);
        setCursor(page.page.nextCursor);
      })
      .catch((e: unknown) => live && setError(toFormFailure(e).message));
    return () => {
      live = false;
    };
  }, []);

  function loadMore(more: string) {
    api.billing
      .payments({ limit: 25, cursor: more })
      .then((page) => {
        setPayments((current) => [...(current ?? []), ...page.data]);
        setCursor(page.page.nextCursor);
      })
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!payments) return <Skeleton className="h-64 w-full" />;
  if (payments.length === 0) {
    return (
      <EmptyState
        icon={Receipt}
        title="No payments yet"
        description="Receipts appear here after your first payment."
        action={
          <Button asChild>
            <Link href="/student/plans">View plans</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Card className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <caption className="sr-only">Your payments, newest first</caption>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Receipt</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Method</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-6">
                  <span className="sr-only">Details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-6 font-mono text-xs">{p.receiptNumber}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(p.createdAt)}</TableCell>
                  <TableCell>{p.lines.map((l) => l.name).join(", ")}</TableCell>
                  <TableCell>{p.method ? humanize(p.method) : "None"}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(p.amountPaise, p.currency)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={p.status} />
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/student/payments/${p.id}`}>
                        {p.status === "captured" || p.status === "refunded" ? "Receipt" : "Details"}
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      {cursor && (
        <Button variant="outline" className="self-center" onClick={() => loadMore(cursor)}>
          Load more
        </Button>
      )}
    </div>
  );
}
