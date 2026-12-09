"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { Search, SearchX } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface FilterableColumn {
  header: string;
  className?: string;
  srOnly?: boolean;
}

export interface FilterableRow {
  id: string;
  /** Lower-cased text matched by the search box. */
  search: string;
  /** Facet values matched by the dropdown filters (a row may carry several values per facet). */
  facets?: Record<string, string | string[]>;
  cells: ReactNode[];
}

export interface Facet {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
}

const ALL = "__all";

/**
 * Table with client-side search and facet filters over server-rendered rows. Filtering is purely a
 * view concern; access control and data selection stay on the server.
 */
export function FilterableTable({
  columns,
  rows,
  facets = [],
  searchPlaceholder = "Search",
  caption,
  emptyTitle = "Nothing to show yet",
}: {
  columns: FilterableColumn[];
  rows: FilterableRow[];
  facets?: Facet[];
  searchPlaceholder?: string;
  caption: string;
  emptyTitle?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Record<string, string>>({});

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (q && !row.search.includes(q)) return false;
      return Object.entries(selected).every(([key, value]) => {
        if (value === ALL) return true;
        const v = row.facets?.[key];
        return Array.isArray(v) ? v.includes(value) : v === value;
      });
    });
  }, [rows, query, selected]);

  const filtered = visible.length !== rows.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <label htmlFor={`${id}-search`} className="sr-only">
            {searchPlaceholder}
          </label>
          <Input
            id={`${id}-search`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          {facets.map((facet) => (
            <Select
              key={facet.key}
              value={selected[facet.key] ?? ALL}
              onValueChange={(v) => setSelected((s) => ({ ...s, [facet.key]: v }))}
            >
              <SelectTrigger
                aria-label={`Filter by ${facet.label.toLowerCase()}`}
                className="w-40 sm:w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All {facet.label.toLowerCase()}</SelectItem>
                {facet.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>
        <p className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">
          {filtered ? `${visible.length} of ${rows.length}` : rows.length}{" "}
          {rows.length === 1 ? "result" : "results"}
        </p>
      </div>
      {visible.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={rows.length ? "No matches" : emptyTitle}
          description={rows.length ? "Try a different search or filter." : undefined}
        />
      ) : (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">{caption}</caption>
              <TableHeader>
                <TableRow>
                  {columns.map((c, i) => (
                    <TableHead
                      key={c.header}
                      className={cn(
                        i === 0 && "pl-6",
                        i === columns.length - 1 && "pr-6",
                        c.className,
                      )}
                    >
                      {c.srOnly ? <span className="sr-only">{c.header}</span> : c.header}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((row) => (
                  <TableRow key={row.id}>
                    {row.cells.map((cell, i) => (
                      <TableCell
                        key={i}
                        className={cn(
                          i === 0 && "pl-6",
                          i === row.cells.length - 1 && "pr-6",
                          columns[i]?.className,
                        )}
                      >
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
