"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, X } from "lucide-react";

import { shortDate, timeOf } from "@/lib/event-display";
import { registerForEvent, updateSecurityData } from "./actions";

type Props = {
  eventType: string;
  eventTitle: string;
  eventStartAt: string;
  slug: string;
  isLoggedIn: boolean;
  initiallyRegistered: boolean;
  hasSecurityData: boolean;
  isFull: boolean;
  studentName?: string | null;
  studentId?: string | null;
  studentEmail?: string | null;
  initialNicNumber?: string;
  initialPhoneNumber?: string;
};

function getInitials(name?: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function EventRegistrationSection({
  eventType,
  eventTitle,
  eventStartAt,
  slug,
  isLoggedIn,
  initiallyRegistered,
  hasSecurityData: initiallyHasSecurityData,
  isFull,
  studentName,
  studentId,
  studentEmail,
  initialNicNumber = "",
  initialPhoneNumber = "",
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [registered, setRegistered] = useState(initiallyRegistered);
  const [hasSecurityData, setHasSecurityData] = useState(
    initiallyHasSecurityData,
  );
  const [error, setError] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [nicNumber, setNicNumber] = useState(initialNicNumber);
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber);

  // 1. Already registered
  if (registered) {
    return (
      <div className="flex animate-fade-in flex-col">
        <p className="mb-3 flex items-center gap-2 text-sm">
          <Check className="h-4 w-4 text-ok" strokeWidth={2} aria-hidden="true" />
          You&apos;re registered
        </p>
        <Link href="/my-events" className="btn-line btn-block">
          View your ticket <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </Link>
        <p className="note">
          {eventType === "industry_visit"
            ? "Bring your physical NIC. It is checked at the company gate."
            : eventType === "virtual"
              ? "The joining link is on your ticket in My Events."
              : "Your ticket and QR code are in My Events."}
        </p>
      </div>
    );
  }

  // 2. Event is full
  if (isFull) {
    return (
      <div className="flex flex-col">
        <button type="button" className="btn-fill btn-block" disabled>
          Full
        </button>
        <p className="note">This event has reached its seat capacity.</p>
      </div>
    );
  }

  // 3. Not signed in
  if (!isLoggedIn) {
    return (
      <div className="flex flex-col">
        <button
          type="button"
          className="btn-fill btn-block"
          onClick={() =>
            router.push(`/auth/login?redirect=/events/${encodeURIComponent(slug)}`)
          }
        >
          Sign in to register
        </button>
        <p className="note">Sign in with your SLIIT account to get a ticket.</p>
      </div>
    );
  }

  const handleRegisterClick = () => {
    setError(null);
    setShowModal(true);
  };

  const onRegister = () => {
    setError(null);
    startTransition(async () => {
      if (!nicNumber.trim() || !phoneNumber.trim()) {
        setError("NIC and phone number are required to register.");
        return;
      }

      if (
        !hasSecurityData ||
        phoneNumber.trim() !== initialPhoneNumber ||
        (!initialNicNumber && nicNumber.trim() !== initialNicNumber)
      ) {
        const updateResult = await updateSecurityData(nicNumber, phoneNumber);
        if (!updateResult.ok) {
          setError(
            updateResult.error === "INVALID_INPUT"
              ? "Enter a valid NIC (e.g. 991234567V or 12 digits) and phone number."
              : updateResult.error === "UPDATE_FAILED"
                ? "Couldn't save your details. Please try again."
                : (updateResult.error ?? "Authentication error."),
          );
          return;
        }
        setHasSecurityData(true);
      }
      setShowModal(false);

      const result = await registerForEvent(slug);

      if (result.ok) {
        setRegistered(true);
        router.refresh();
        return;
      }

      switch (result.error) {
        case "EVENT_FULL":
          setError("This event is already full.");
          router.refresh();
          break;
        case "REGISTRATION_CLOSED":
          setError("Registration for this event has closed.");
          break;
        case "ALREADY_REGISTERED":
          setRegistered(true);
          break;
        case "PREVIOUSLY_CANCELLED":
          setError(
            "This registration was cancelled. Please contact the event organizers if you need to register again.",
          );
          break;
        case "NOT_AUTHENTICATED":
          setError("Please sign in to register.");
          break;
        case "SECURITY_DATA_REQUIRED":
          setHasSecurityData(false);
          setShowModal(true);
          setError("NIC and Phone Number are required for this event.");
          break;
        default:
          setError("Something went wrong. Please try again.");
      }
    });
  };

  return (
    <div className="flex flex-col">
      {studentName && (
        <p className="mb-3 truncate text-xs text-mut">
          Registering as <span className="text-ink">{studentName}</span>
          {studentId && <span className="tabular"> · {studentId}</span>}
        </p>
      )}

      <button
        type="button"
        onClick={handleRegisterClick}
        disabled={isPending}
        className="btn-fill btn-block"
      >
        {isPending ? "Registering…" : "Register"}
      </button>
      <p className="note">
        {eventType === "industry_visit"
          ? "Your NIC is only shared with the company for this visit."
          : eventType === "virtual"
            ? "The joining link appears on your ticket in My Events."
            : "Your ticket and QR code appear in My Events right away."}
      </p>

      {error && !showModal && (
        <p role="alert" className="mt-4 border-l-2 border-full pl-3 text-sm text-full">
          {error}
        </p>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="security-title"
          className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-[rgb(10_12_30/0.45)] sm:items-center sm:p-4"
          onClick={() => !isPending && setShowModal(false)}
        >
          <div
            className="w-full max-w-md animate-sheet rounded-t-3xl border border-hair bg-panel p-6 pb-8 sm:animate-pop sm:rounded-3xl sm:pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-hair2 sm:hidden" />
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 id="security-title" className="text-xl font-semibold tracking-tight text-ink">
                  Register
                </h2>
                <p className="truncate text-sm text-mut">
                  {eventTitle} · {shortDate(eventStartAt)}, {timeOf(eventStartAt)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-ink transition-colors hover:bg-hair"
                onClick={() => {
                  setShowModal(false);
                  setError(null);
                }}
                disabled={isPending}
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {(studentName || studentId || studentEmail) && (
              <div className="mb-5 flex items-center gap-3.5 rounded-2xl bg-soft px-4 py-3">
                <div
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel text-xs font-semibold text-ink"
                >
                  {getInitials(studentName)}
                </div>
                <div className="flex min-w-0 flex-col">
                  {studentName && (
                    <span className="truncate text-sm font-medium text-ink">
                      {studentName}
                    </span>
                  )}
                  {(studentId || studentEmail) && (
                    <span className="tabular truncate text-xs text-mut">
                      {[studentId, studentEmail].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div className="grid gap-1.5">
                <label htmlFor="nic" className="text-sm font-medium text-ink">
                  NIC number
                </label>
                <input
                  id="nic"
                  className="inp rounded-xl"
                  placeholder="199912345678 or 991234567V"
                  value={nicNumber}
                  onChange={(e) => setNicNumber(e.target.value)}
                  disabled={isPending}
                  readOnly={Boolean(initialNicNumber)}
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="phone" className="text-sm font-medium text-ink">
                  Phone
                </label>
                <input
                  id="phone"
                  className="inp rounded-xl"
                  type="tel"
                  inputMode="tel"
                  placeholder="071 234 5678"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  disabled={isPending}
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-4 border-l-2 border-full pl-3 text-sm text-full">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={onRegister}
              disabled={isPending}
              className="btn-fill btn-block mt-6 rounded-full"
            >
              {isPending ? "Saving…" : "Confirm registration"}
            </button>
            <p className="mt-3 text-center text-xs text-mut">
              NIC is only shared with the company for this visit.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
