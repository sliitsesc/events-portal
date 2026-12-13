"use client";

import { Fragment, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Search,
  ShieldCheck,
} from "lucide-react";

export type EnrichedAuditLog = {
  rowKey: string;
  createdAt: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  adminId: string | null;
  adminName: string | null;
  adminEmail: string | null;
  details: Record<string, unknown> | null;
  rawPayload: unknown;
};

type DiffEntry = {
  field: string;
  before: unknown;
  after: unknown;
};

const IGNORED_DIFF_KEYS = new Set(["id", "updated_at", "created_at"]);

function formatLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function formatActionLabel(action: string): string {
  return action
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getActionBadgeStyle(action: string): string {
  const upper = action.toUpperCase();
  if (upper.includes("CREATE")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
  }
  if (upper.includes("UPDATE") || upper.includes("EDIT")) {
    return "border-sky-500/30 bg-sky-500/10 text-sky-400";
  }
  if (upper.includes("DELETE") || upper.includes("CANCEL") || upper.includes("REMOVE")) {
    return "border-rose-500/30 bg-rose-500/10 text-rose-400";
  }
  return "border-zinc-500/30 bg-zinc-500/10 text-zinc-300";
}

function formatColomboTimestamp(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "-", time: "" };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: iso, time: "" };

  return {
    date: new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Colombo",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(parsed),
    time: new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Colombo",
      hour: "numeric",
      minute: "2-digit",
    }).format(parsed),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function formatCompactValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "string") {
    return value.length > 48 ? `${value.slice(0, 45)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    const serialized = JSON.stringify(value);
    return serialized.length > 48 ? `${serialized.slice(0, 45)}…` : serialized;
  } catch {
    return "[object]";
  }
}

function extractTargetTitle(details: Record<string, unknown> | null): string | null {
  if (!details) return null;
  if (typeof details.title === "string" && details.title.trim()) {
    return details.title.trim();
  }
  const after = asRecord(details.after);
  if (after && typeof after.title === "string" && after.title.trim()) {
    return after.title.trim();
  }
  const before = asRecord(details.before);
  if (before && typeof before.title === "string" && before.title.trim()) {
    return before.title.trim();
  }
  return null;
}

function computeDiffs(details: Record<string, unknown> | null): DiffEntry[] | null {
  if (!details || !("before" in details) || !("after" in details)) {
    return null;
  }

  const before = asRecord(details.before) ?? {};
  const after = asRecord(details.after) ?? {};
  const allKeys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));

  const diffs: DiffEntry[] = [];
  for (const key of allKeys) {
    if (IGNORED_DIFF_KEYS.has(key)) continue;
    const prevVal = before[key] ?? null;
    const nextVal = after[key] ?? null;

    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      diffs.push({ field: key, before: prevVal, after: nextVal });
    }
  }

  return diffs;
}

function CopyIdChip({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures on non-HTTPS origins
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy full ID: ${id}`}
      className="inline-flex items-center gap-1 rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      <span>{id.slice(0, 8)}…</span>
      {copied ? (
        <Check className="h-3 w-3 text-emerald-400" />
      ) : (
        <Copy className="h-3 w-3 opacity-60" />
      )}
    </button>
  );
}

export function AuditLogsClient({ logs }: { logs: EnrichedAuditLog[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState<string>("ALL");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [copiedPayloadKey, setCopiedPayloadKey] = useState<string | null>(null);

  const actionTypes = useMemo(() => {
    const unique = Array.from(new Set(logs.map((log) => log.action)));
    return ["ALL", ...unique];
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return logs.filter((log) => {
      if (actionFilter !== "ALL" && log.action !== actionFilter) {
        return false;
      }

      if (!q) return true;

      const targetTitle = extractTargetTitle(log.details)?.toLowerCase() ?? "";
      return (
        log.action.toLowerCase().includes(q) ||
        log.targetType.toLowerCase().includes(q) ||
        (log.targetId?.toLowerCase().includes(q) ?? false) ||
        targetTitle.includes(q) ||
        (log.adminName?.toLowerCase().includes(q) ?? false) ||
        (log.adminEmail?.toLowerCase().includes(q) ?? false) ||
        (log.adminId?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, searchQuery, actionFilter]);

  const toggleExpand = (rowKey: string) => {
    setExpandedRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }));
  };

  const handleCopyPayload = async (rowKey: string, payload: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopiedPayloadKey(rowKey);
      setTimeout(() => setCopiedPayloadKey(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h2 className="text-xl font-semibold tracking-tight">Audit Logs</h2>
            <span className="rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              {filteredLogs.length} {filteredLogs.length === 1 ? "event" : "events"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Immutable security trail of administrative changes (Asia/Colombo).
          </p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search event title, admin, or ID…"
            className="w-full rounded-lg border bg-background py-1.5 pl-9 pr-3 text-sm outline-none transition focus:border-foreground/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {actionTypes.map((action) => {
            const isActive = actionFilter === action;
            return (
              <button
                key={action}
                type="button"
                onClick={() => setActionFilter(action)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  isActive
                    ? "bg-foreground text-background"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {action === "ALL" ? "All Actions" : formatActionLabel(action)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Audit Table */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card/50 p-10 text-center">
          <p className="text-sm font-medium">No matching audit logs</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing your search query or switching the action filter.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <th className="w-10 px-3 py-3" />
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Changes / Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredLogs.map((log) => {
                const isExpanded = Boolean(expandedRows[log.rowKey]);
                const timestamp = formatColomboTimestamp(log.createdAt);
                const targetTitle = extractTargetTitle(log.details);
                const diffs = computeDiffs(log.details);

                return (
                  <Fragment key={log.rowKey}>
                    <tr className="transition-colors hover:bg-muted/30">
                      {/* Expand Toggle */}
                      <td className="px-3 py-3.5 align-top">
                        <button
                          type="button"
                          onClick={() => toggleExpand(log.rowKey)}
                          aria-label={isExpanded ? "Collapse payload" : "Expand payload"}
                          className="rounded p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>

                      {/* Timestamp */}
                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <div className="font-medium text-foreground">{timestamp.date}</div>
                        <div className="text-xs text-muted-foreground">{timestamp.time}</div>
                      </td>

                      {/* Actor */}
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-medium text-foreground">
                          {log.adminName ?? log.adminEmail ?? "System / Admin"}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {log.adminName && log.adminEmail && (
                            <span className="text-xs text-muted-foreground">
                              {log.adminEmail}
                            </span>
                          )}
                          {log.adminId && <CopyIdChip id={log.adminId} />}
                        </div>
                      </td>

                      {/* Action Badge */}
                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getActionBadgeStyle(
                            log.action,
                          )}`}
                        >
                          {formatActionLabel(log.action)}
                        </span>
                      </td>

                      {/* Target */}
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-medium text-foreground">
                          {targetTitle ?? formatLabel(log.targetType)}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="capitalize">{log.targetType}</span>
                          {log.targetId && <CopyIdChip id={log.targetId} />}
                        </div>
                      </td>

                      {/* Smart Diffs or Compact Metadata Chips */}
                      <td className="px-4 py-3.5 align-top">
                        {diffs !== null ? (
                          diffs.length === 0 ? (
                            <span className="text-xs italic text-muted-foreground">
                              No field changes recorded
                            </span>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              {diffs.map((diff) => (
                                <div
                                  key={diff.field}
                                  className="flex flex-wrap items-center gap-1.5 text-xs"
                                >
                                  <span className="font-medium text-foreground">
                                    {formatLabel(diff.field)}:
                                  </span>
                                  <span className="rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-rose-300 line-through">
                                    {formatCompactValue(diff.before)}
                                  </span>
                                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                                  <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-emerald-300">
                                    {formatCompactValue(diff.after)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )
                        ) : log.details ? (
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(log.details)
                              .filter(([key]) => key !== "title" && key !== "id")
                              .map(([key, value]) => (
                                <span
                                  key={key}
                                  className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 text-xs"
                                >
                                  <span className="text-muted-foreground">
                                    {formatLabel(key)}:
                                  </span>
                                  <span className="font-medium text-foreground">
                                    {formatCompactValue(value)}
                                  </span>
                                </span>
                              ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>

                    {/* Expandable Raw Payload Inspector */}
                    {isExpanded && (
                      <tr className="bg-muted/20">
                        <td colSpan={6} className="px-6 py-4">
                          <div className="flex items-center justify-between pb-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Raw Audit Payload
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyPayload(log.rowKey, log.rawPayload)}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs font-medium transition hover:bg-muted"
                            >
                              {copiedPayloadKey === log.rowKey ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy JSON
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="max-h-64 overflow-auto rounded-lg border bg-background p-3 font-mono text-xs leading-relaxed text-muted-foreground">
                            {JSON.stringify(log.rawPayload, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
