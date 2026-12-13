import { createClient } from "@/lib/supabase/server";
import { AuditLogsClient, type EnrichedAuditLog } from "./AuditLogsClient";

type AuditRow = {
  id?: string;
  admin_id?: string | null;
  action_description?: string | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
};

function parseActionDescription(raw: string | null | undefined) {
  if (!raw) {
    return {
      action: "UNKNOWN",
      targetType: "system",
      targetId: null as string | null,
      details: null as Record<string, unknown> | null,
      rawPayload: null as unknown,
    };
  }

  try {
    const parsed = JSON.parse(raw) as {
      action?: string;
      targetType?: string;
      targetId?: string | null;
      details?: unknown;
    };

    const details =
      parsed.details &&
      typeof parsed.details === "object" &&
      !Array.isArray(parsed.details) &&
      Object.keys(parsed.details as object).length > 0
        ? (parsed.details as Record<string, unknown>)
        : null;

    return {
      action: parsed.action ?? "UNKNOWN",
      targetType: parsed.targetType ?? "system",
      targetId: parsed.targetId ?? null,
      details,
      rawPayload: parsed,
    };
  } catch {
    return {
      action: "LEGACY",
      targetType: "system",
      targetId: null,
      details: { message: raw } as Record<string, unknown>,
      rawPayload: raw,
    };
  }
}

export default async function AuditLogsPage() {
  const supabase = await createClient();

  let query = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (query.error) {
    query = await supabase.from("audit_logs").select("*").limit(200);
  }

  const rows = (query.data ?? []) as AuditRow[];

  // Batch-resolve admin names/emails in a single query
  const adminIds = Array.from(
    new Set(
      rows
        .map((row) => row.admin_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  const profileMap = new Map<string, ProfileRow>();
  if (adminIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", adminIds);

    for (const profile of (profiles ?? []) as ProfileRow[]) {
      profileMap.set(profile.id, profile);
    }
  }

  const enrichedLogs: EnrichedAuditLog[] = rows.map((row, index) => {
    const parsed = parseActionDescription(row.action_description);
    const admin = row.admin_id ? profileMap.get(row.admin_id) : undefined;

    return {
      rowKey: row.id ?? `${row.admin_id ?? "unknown"}-${row.created_at ?? index}-${index}`,
      createdAt: row.created_at ?? null,
      action: parsed.action,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      adminId: row.admin_id ?? null,
      adminName: admin?.full_name ?? null,
      adminEmail: admin?.email ?? null,
      details: parsed.details,
      rawPayload: parsed.rawPayload,
    };
  });

  return <AuditLogsClient logs={enrichedLogs} />;
}
