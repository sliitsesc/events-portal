import { requireAdmin } from "@/lib/auth/require-role";
import { EventForm } from "../shared/EventForm";

export default async function NewEventPage() {
  await requireAdmin();

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold tracking-tight">Create event</h2>
      <EventForm />
    </div>
  );
}

