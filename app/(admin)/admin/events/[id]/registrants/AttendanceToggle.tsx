"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { toggleAttendanceOnServer } from "./actions";

type Props = {
  registrationId: string;
  initialAttended: boolean;
};

export function AttendanceToggle({ registrationId, initialAttended }: Props) {
  const [attended, setAttended] = useState(initialAttended);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    setAttended(initialAttended);
  }, [initialAttended]);

  const onClick = () => {
    const nextAttended = !attended;
    startTransition(async () => {
      try {
        await toggleAttendanceOnServer(registrationId, nextAttended);
        setAttended(nextAttended);
        router.refresh();
      } catch (error) {
        console.error("Failed to update attendance", error);
      }
    });
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={attended}
      aria-label={attended ? "Mark as not attended" : "Mark as attended"}
      disabled={isPending}
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-2.5 text-xs font-medium text-ink disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          attended
            ? "border-ok bg-ok"
            : "border-hair2 bg-soft"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
            attended ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </span>
      <span className={attended ? "text-ok" : "text-mut"}>
        {isPending ? "Saving…" : attended ? "Attended" : "Absent"}
      </span>
    </button>
  );
}
