import { notFound } from "next/navigation";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/require-role";
import { isPast } from "@/lib/event-display";
import { LiveTable } from "./LiveTable";

type RegistrantRow = {
  id: string;
  user_id: string;
  created_at: string;
  status: string;
  attended: boolean;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  student_id: string | null;
  email: string | null;
  nic_number: string | null;
  phone_number: string | null;
};

type PageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function EventRegistrantsPage(props: PageProps) {
  const params = await props.params;
  const { supabase } = await requireAdmin();

  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("id, title, start_at, end_at, type, status")
    .eq("id", params.id)
    .single();

  if (eventError || !event) {
    notFound();
  }

  // Cancelled registrations can only be restored while students could still
  // register: the event is published and has not ended.
  const canRestore = event.status === "published" && !isPast(event);

  const { data, error } = await supabase
    .from("event_registrations")
    .select("id, user_id, created_at, status, attended")
    .eq("event_id", event.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error loading registrants", error);
  }

  const rows = (data ?? []) as RegistrantRow[];
  const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))];
  const adminSupabase = createAdminClient();

  let profileMap = new Map<string, ProfileRow>();
  if (userIds.length > 0) {
    const profileReader = adminSupabase ?? supabase;
    const { data: profileData, error: profileError } = await profileReader
      .from("profiles")
      .select("id, full_name, student_id, email, nic_number, phone_number")
      .in("id", userIds);

    if (profileError) {
      console.error("Error loading profiles for registrants", profileError);
    } else {
      if ((profileData?.length ?? 0) < userIds.length && !adminSupabase) {
        console.warn(
          "Profiles query returned partial rows. This usually means profiles RLS blocks admin-wide reads. Configure an admin SELECT policy or SUPABASE_SERVICE_ROLE_KEY.",
        );
      }

      profileMap = new Map(
        ((profileData ?? []) as ProfileRow[]).map((profile) => [
          profile.id,
          profile,
        ]),
      );
    }

    const usersNeedingAuthLookup = userIds.filter((id) => !profileMap.has(id));

    if (usersNeedingAuthLookup.length > 0 && adminSupabase) {
      const recoveredProfiles = (
        await Promise.all(
          usersNeedingAuthLookup.map(async (userId) => {
            const { data: authData, error: authError } =
              await adminSupabase.auth.admin.getUserById(userId);

            if (authError || !authData?.user) {
              if (authError) {
                console.error(
                  "Error reading auth user for registrant profile",
                  userId,
                  authError,
                );
              }
              return null;
            }

            const existing = profileMap.get(userId);
            const email =
              existing?.email ?? authData.user.email?.trim().toLowerCase() ?? null;
            const fullName =
              existing?.full_name ??
              (typeof authData.user.user_metadata?.full_name === "string"
                ? authData.user.user_metadata.full_name.trim()
                : email
                  ? email.split("@")[0]
                  : null);
            const studentId =
              existing?.student_id?.trim() ||
              (typeof authData.user.user_metadata?.student_id === "string"
                ? authData.user.user_metadata.student_id.trim() || null
                : null);

            return {
              isNew: !existing,
              profile: {
                id: userId,
                email,
                full_name: fullName,
                student_id: studentId,
                nic_number: existing?.nic_number ?? null,
                phone_number: existing?.phone_number ?? null,
              },
            };
          }),
        )
      ).filter(
        (entry): entry is NonNullable<typeof entry> => entry !== null,
      );

      const newProfilesToInsert = recoveredProfiles
        .filter((entry) => entry.isNew)
        .map((entry) => entry.profile);

      if (newProfilesToInsert.length > 0) {
        const { error: upsertRecoveredError } = await adminSupabase
          .from("profiles")
          .upsert(newProfilesToInsert, { onConflict: "id" });

        if (upsertRecoveredError) {
          console.error(
            "Error upserting recovered registrant profiles",
            upsertRecoveredError,
          );
        }
      }

      recoveredProfiles.forEach(({ profile }) => {
        profileMap.set(profile.id, profile);
      });
    }
  }

  const initialRows = rows.map((row) => {
    const profile = profileMap.get(row.user_id) ?? null;
    const safeEmail = profile?.email?.trim() || null;
    const safeName =
      profile?.full_name?.trim() ||
      (safeEmail ? safeEmail.split("@")[0] : `User ${row.user_id.slice(0, 8)}`);

    return {
      id: row.id,
      user_id: row.user_id,
      created_at: row.created_at,
      status: row.status,
      attended: row.attended,
      full_name: safeName,
      student_id: profile?.student_id?.trim() || null,
      email: safeEmail,
      nic_number: profile?.nic_number ?? null,
      phone_number: profile?.phone_number ?? null,
    };
  });

  return (
    <LiveTable
      eventId={event.id}
      eventType={event.type}
      eventTitle={event.title}
      eventStartAt={event.start_at}
      canRestore={canRestore}
      initialRows={initialRows}
    />
  );
}
