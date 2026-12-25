"use server";

import { writeAdminAuditLog } from "@/app/utils/audit";
import { createClient } from "@/lib/supabase/server";

async function requireAdminClient() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Not authenticated");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    throw new Error("Not authorized");
  }

  return supabase;
}

export async function toggleAttendanceOnServer(
  id: string,
  attended: boolean,
) {
  const supabase = await requireAdminClient();

  const { error } = await supabase
    .from("event_registrations")
    .update({ attended })
    .eq("id", id);

  if (error) {
    throw error;
  }

  await writeAdminAuditLog({
    action: "REGISTRATION_ATTENDANCE_UPDATED",
    targetType: "registration",
    targetId: id,
    details: {
      attended,
    },
  });
}

export async function logRegistrantsCsvExport(
  eventId: string,
  rowCount: number,
) {
  const supabase = await requireAdminClient();

  const { data: event, error } = await supabase
    .from("events")
    .select("id, title, type")
    .eq("id", eventId)
    .single();

  if (error || !event) {
    throw new Error("Event not found");
  }

  const safeRowCount =
    Number.isFinite(rowCount) && rowCount >= 0 ? Math.floor(rowCount) : 0;

  await writeAdminAuditLog({
    action: "REGISTRANTS_CSV_EXPORTED",
    targetType: "event",
    targetId: event.id,
    details: {
      eventTitle: event.title,
      eventType: event.type,
      rowCount: safeRowCount,
      includesNicAndPhone: event.type === "industry_visit",
    },
  });
}
